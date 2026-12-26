import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { request } from 'node:http';
import { connect } from 'node:net';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const [node18,chrome,node18old]=process.argv.slice(2);
assert.ok(node18&&chrome,'Pass absolute Node18 and Chrome executables');
const serverFile=fileURLToPath(new URL('./server.mjs',import.meta.url));
const cookies=[
    'theme=blue; Expires=Tue, 01 Jan 2030 00:00:00 GMT; Path=/; SameSite=Lax',
    'locale=fr; Path=/; HttpOnly; SameSite=Lax',
    'detail=compact; Path=/details; SameSite=Lax'
];
const kinds=['native','html','ordered'];
const bridges=['flat','owned','modern'];
const expected='<main><h1>Preference preview</h1><p>Blue &amp; &lt;preview&gt;</p></main>';
const metadata=['content-type','cache-control','content-security-policy'];
function start(executable){
    const child=spawn(executable,['--unhandled-rejections=strict',serverFile],{stdio:['ignore','pipe','pipe']});
    let stdout='',stderr='';
    child.stderr.on('data',b=>stderr+=b);
    const ready=new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(Error('Server startup timed out: '+stderr)),5000);
        const done=(fn,value)=>{clearTimeout(timeout);fn(value);};
        child.stdout.on('data',b=>{
            stdout+=b;
            if(stdout.includes('\n')){
                try{done(resolve,JSON.parse(stdout.split('\n')[0]));}
                catch(error){done(reject,error);}
            }
        });
        child.on('error',error=>done(reject,error));
        child.on('exit',code=>done(reject,Error('Server exited '+code+': '+stderr)));
    });
    const close=async()=>{if(child.exitCode!==null||child.signalCode!==null)return;const exit=once(child,'exit');child.kill();await exit;};
    return {ready,close};
}
function wire(url,method='GET'){
    return new Promise((resolve,reject)=>{
        const req=request(url,{method,headers:{'accept-encoding':'identity'}},res=>{
            const chunks=[];res.on('data',b=>chunks.push(b));res.on('error',reject);
            res.on('end',()=>{
                const fields=[];
                for(let i=0;i<res.rawHeaders.length;i+=2)if(res.rawHeaders[i].toLowerCase()==='set-cookie')fields.push(res.rawHeaders[i+1]);
                resolve({status:res.statusCode,body:Buffer.concat(chunks).toString('utf8'),fields,headers:res.headers,complete:res.complete});
            });
        });req.on('error',reject);req.setTimeout(5000,()=>req.destroy(Error('HTTP timeout')));req.end();
    });
}
function rawHead(origin,path){
    return new Promise((resolve,reject)=>{
        const url=new URL(origin),chunks=[];
        const socket=connect(Number(url.port),url.hostname,()=>socket.write('HEAD '+path+' HTTP/1.1\r\nHost: '+url.host+'\r\nConnection: close\r\n\r\n'));
        socket.on('data',b=>chunks.push(b));socket.on('error',reject);
        socket.setTimeout(5000,()=>socket.destroy(Error('Raw HEAD timeout')));
        socket.on('end',()=>{
            const raw=Buffer.concat(chunks),split=raw.indexOf('\r\n\r\n');assert.ok(split>0);
            const lines=raw.subarray(0,split).toString('latin1').split('\r\n');
            resolve({status:Number(lines[0].split(' ')[1]),fields:lines.filter(x=>x.toLowerCase().startsWith('set-cookie:')).map(x=>x.slice(x.indexOf(':')+1).trim()),payloadBytes:raw.length-split-4});
        });
    });
}
const cookieState=cookies=>cookies.map(({name,value,path,httpOnly,sameSite})=>({name,value,path,httpOnly,sameSite})).sort((a,b)=>a.name.localeCompare(b.name));
const expectedJar=[
    {name:'detail',value:'compact',path:'/details',httpOnly:false,sameSite:'Lax'},
    {name:'locale',value:'fr',path:'/',httpOnly:true,sameSite:'Lax'},
    {name:'theme',value:'blue',path:'/',httpOnly:false,sameSite:'Lax'}
];

async function run(browser,executable){
    const server=start(executable);
    try{
        const info=await server.ready,{origin,hasGetSetCookie,direct}=info;
        for(const kind of kinds){
            assert.deepEqual(direct[kind],direct.native);
            assert.equal(direct[kind].body,expected);
            assert.equal(direct[kind].combined,cookies.join(', '));
            assert.deepEqual(direct[kind].separate,hasGetSetCookie?cookies:null);
            assert.deepEqual(direct[kind].fields,hasGetSetCookie?cookies:[cookies.join(', ')]);
        }
        if(info.node==='v18.12.1'){
            assert.deepEqual(info.adapterControl,{
                native:{error:'ERR_STREAM_PUSH_AFTER_EOF',bytes:0},
                html:{error:'ERR_STREAM_PUSH_AFTER_EOF',bytes:0},ordered:{body:expected}
            });
        }else if(['v18.20.8','v24.24.0'].includes(info.node)){
            assert.deepEqual(info.adapterControl,Object.fromEntries(kinds.map(kind=>[kind,{body:expected}])));
        }
        const state=()=>fetch(origin+'/state').then(r=>r.json());
        const wireResults=[];
        for(const kind of kinds)for(const bridge of bridges){
            const path='/set/'+kind+'/'+bridge;
            const get=await wire(origin+path),before=await state(),head=await wire(origin+path,'HEAD'),raw=await rawHead(origin,path),after=await state();
            assert.deepEqual(after,before);assert.equal(head.body,'');assert.equal(raw.payloadBytes,0);
            if(bridge==='modern'&&!hasGetSetCookie){
                assert.equal(get.status,501);assert.equal(head.status,501);assert.equal(raw.status,501);assert.deepEqual(get.fields,[]);
                wireResults.push({kind,bridge,status:501,headBytes:0,rawHeadBytes:0,fields:[]});continue;
            }
            assert.equal(get.status,200);assert.equal(head.status,200);assert.equal(raw.status,200);
            assert.equal(get.body,expected);assert.equal(get.complete,true);assert.equal(head.complete,true);
            for(const name of metadata)assert.equal(head.headers[name],get.headers[name]);
            assert.equal(get.headers['cache-control'],'private, no-store');assert.equal(get.headers.etag,undefined);
            const fields=bridge==='flat'?(hasGetSetCookie?[cookies[2]]:[cookies.join(', ')]):cookies;
            assert.deepEqual(get.fields,fields);assert.deepEqual(head.fields,fields);assert.deepEqual(raw.fields,fields);
            wireResults.push({kind,bridge,status:200,bytes:Buffer.byteLength(get.body),sha256:createHash('sha256').update(get.body).digest('hex'),fields,headBytes:0,rawHeadBytes:0});
        }
        assert.equal((await wire(origin+'/set/html/owned','POST')).status,405);
        assert.equal((await wire(origin+'/missing')).status,404);
        assert.deepEqual(await state(),Object.fromEntries(kinds.map(kind=>[kind,hasGetSetCookie?3:2])));
        const browserResults=[];
        // All three response constructors are covered on the wire; the browser
        // checks each transfer strategy with both HTML wrappers.
        for(const kind of ['html','ordered'])for(const bridge of bridges){
            if(bridge==='modern'&&!hasGetSetCookie)continue;
            const context=await browser.newContext({javaScriptEnabled:false});
            try{
                await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
                const page=await context.newPage();
                assert.equal((await page.goto(origin+'/set/'+kind+'/'+bridge)).status(),200);
                assert.equal(await page.getByRole('heading',{name:'Preference preview'}).count(),1);
                assert.equal(await page.locator('p').textContent(),'Blue & <preview>');
                assert.equal(await page.locator('script,preview').count(),0);
                const jar=cookieState(await context.cookies());
                const root=JSON.parse(await (await page.goto(origin+'/echo')).text());
                const detail=JSON.parse(await (await page.goto(origin+'/details/echo')).text());
                if(bridge==='flat')assert.ok(jar.length<expectedJar.length);
                else{
                    assert.deepEqual(jar,expectedJar);assert.deepEqual(root,['locale=fr','theme=blue']);
                    assert.deepEqual(detail,['detail=compact','locale=fr','theme=blue']);
                }
                browserResults.push({kind,bridge,jar,root,detail});
            }finally{await context.close();}
        }
        return {node:info.node,hasGetSetCookie,direct:direct.native,adapterControl:info.adapterControl,wire:wireResults,browser:browserResults};
    }finally{await server.close();}
}

const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
try{
    const results=[];
    for(const executable of [node18old,node18,process.execPath].filter(Boolean))results.push(await run(browser,executable));
    console.log(JSON.stringify({chrome:browser.version(),results},null,2));
}finally{await browser.close();}
