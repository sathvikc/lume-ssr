import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { get } from 'node:http';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const [bun,deno,chrome] = process.argv.slice(2);
if (!bun || !deno || !chrome) throw Error('Pass absolute Bun, Deno and Chrome executables');
const file=fileURLToPath(new URL('./server.mjs',import.meta.url));
const configs=[
    ['bun',bun,['run','--no-install',file]],
    ['deno-legacy',deno,['run','--cached-only','--node-modules-dir=manual','--allow-net=127.0.0.1',file]],
    ['deno-no-legacy',deno,['run','--cached-only','--node-modules-dir=manual','--unstable-no-legacy-abort','--allow-net=127.0.0.1',file]]
];
function deadline(promise,label) {
    return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('Timed out: '+label)),5000);
        promise.then(resolve,reject).finally(()=>clearTimeout(timer));
    });
}
async function eventually(check,label) {
    for(let i=0;i<100;i++){ const value=await check(); if(value) return value; await sleep(40); }
    throw Error('Timed out: '+label);
}
async function start(command,args) {
    const child=spawn(command,args,{cwd:fileURLToPath(new URL('.',import.meta.url)),stdio:['ignore','pipe','pipe']});
    let stdout='',stderr='';
    child.stderr.on('data',chunk=>stderr+=chunk);
    const close=async()=>{if(child.exitCode!==null || child.signalCode!==null)return;const exited=once(child,'exit');child.kill();await deadline(exited,'server exit');};
    try {
        const info=await deadline(new Promise((resolve,reject)=>{
            child.stdout.on('data',chunk=>{
                stdout+=chunk;
                if(stdout.includes('\n')) {
                    try { resolve(JSON.parse(stdout.split('\n')[0])); } catch(e){ reject(e); }
                }
            });
            child.on('error',reject);
            child.on('exit',code=>reject(Error('Server exited '+code+': '+stderr)));
        }),'server startup');
        return {...info,stderr:()=>stderr,close};
    } catch(error) { await close(); throw error; }
}
function wire(url) {
    let request,response,text='',ended=false,aborted=false,error=false;
    const opened=new Promise((resolve,reject)=>{
        request=get(url,{headers:{'accept-encoding':'identity'}},res=>{
            response=res;
            res.setEncoding('utf8');
            res.on('data',data=>text+=data);
            res.on('end',()=>ended=true);
            res.on('aborted',()=>aborted=true);
            res.on('error',()=>error=true);
            resolve();
        });
        request.on('error',err=>{if(!response)reject(err);else error=true;});
    });
    return {opened,text:()=>text,state:()=>({ended,aborted,error,complete:response?.complete??false}),
        status:()=>response.statusCode,headers:()=>response.headers,
        destroy:()=>request.destroy(),pause:()=>response.pause(),resume:()=>response.resume()};
}
const finished=s=>s.ended||s.aborted||s.error;

async function run(browser,label,command,args) {
    const server=await start(command,args), origin=server.origin;
    const state=id=>fetch(origin+'/state/'+id).then(r=>r.json());
    const release=(id,row)=>fetch(origin+'/release/'+id+'?row='+row,{method:'POST'}).then(r=>assert.equal(r.status,204));
    const cleanup=id=>eventually(async()=>{const s=await state(id);return s.finally===1?s:null;},id+' cleanup');
    const metadata=async path=>{
        const r=await fetch(origin+path);
        return {status:r.status,body:await r.text(),csp:r.headers.get('content-security-policy')};
    };
    const open=async id=>{
        const response=wire(origin+'/report/'+id);
        await deadline(response.opened,id+' response');
        await eventually(()=>response.text().includes('<h1>Stock</h1>'),id+' shell');
        return response;
    };
    try {
        const head=await fetch(origin+'/report/head',{method:'HEAD'});
        assert.equal(head.status,202);assert.equal(await head.text(),'');assert.equal((await state('head')).opens,0);
        assert.equal((await metadata('/missing')).status,404);
        assert.equal((await metadata('/preflight-failure')).status,503);

        const early=wire(origin+'/report/early-failure');
        let earlyResponse;
        try {
            await deadline(early.opened,'native early failure response');
            await eventually(()=>finished(early.state()),'native early termination');
            earlyResponse={status:early.status(),body:early.text(),wire:early.state()};
        } catch(error) {
            if(error.code!=='ECONNRESET') throw error;
            earlyResponse={status:null,networkError:error.code};
        }
        const earlyStats=await cleanup('early-failure');
        assert.equal(earlyStats.returns,1);assert.equal(earlyStats.workAborts,1);
        assert.doesNotMatch(earlyResponse.body??'',/<h1>Stock|Complete/);
        if(label==='bun') assert.deepEqual(earlyResponse,{status:null,networkError:'ECONNRESET'});
        else {assert.equal(earlyResponse.status,202);assert.equal(earlyResponse.wire.complete,false);}

        const buffered=await metadata('/buffered');
        assert.equal(buffered.status,202);
        assert.match(buffered.body,/Tea &amp; coffee/);
        assert.match(buffered.body,/&lt;img src=x onerror=alert\(1\)&gt;/);
        assert.doesNotMatch(buffered.body,/<script\b|<img\b/);
        const full=await open('full');
        assert.equal(full.status(),202);
        assert.equal(full.headers()['content-security-policy'],buffered.csp);
        assert.equal(full.headers()['content-type'],'text/html; charset=utf-8');
        assert.doesNotMatch(full.text(),/<li>|Complete/);
        const first=await state('full');
        await release('full',1);
        await sleep(80);assert.doesNotMatch(full.text(),/<li>/);
        await release('full',0);
        await eventually(()=>full.text().includes('&lt;img src=x'),'ordered first two rows');
        assert.doesNotMatch(full.text(),/日本|Complete/);
        full.pause();await release('full',2);await sleep(80);full.resume();
        await eventually(()=>full.state().ended,'complete response');
        assert.equal(full.text(),buffered.body);assert.equal(full.state().complete,true);
        const normal=await cleanup('full');
        assert.equal(normal.opens,1);assert.equal(normal.returns,0);assert.equal(normal.next,6);assert.equal(normal.workAborts,0);

        const drop=await open('disconnect');drop.destroy();
        const disconnected=await cleanup('disconnect');
        assert.equal(disconnected.returns,1);assert.equal(disconnected.workAborts,1);
        assert.doesNotMatch(drop.text(),/Complete/);

        // Separate native stream cancellation from forwarding Request.signal.
        const control=await open('disconnect-no-signal');control.destroy();
        await eventually(async()=>{const s=await state('disconnect-no-signal');return s.requestAborts===1?s:null;},'control request signal');
        await sleep(150);
        const noSignalBeforeRelease=await state('disconnect-no-signal');
        for(let i=0;i<3;i++) await release('disconnect-no-signal',i);
        await cleanup('disconnect-no-signal');

        const bad=await open('late-failure');
        await release('late-failure',0);
        await eventually(()=>bad.text().includes('Tea &amp; coffee'),'first row before failure');
        await release('late-failure',1);
        await eventually(()=>finished(bad.state()),'late termination');
        const failed=await cleanup('late-failure');
        assert.equal(bad.status(),202);assert.equal(bad.state().complete,false);
        assert.doesNotMatch(bad.text(),/Complete|日本/);
        assert.equal(failed.returns,1);assert.equal(failed.workAborts,1);
        assert.equal((await metadata('/ready')).body,'ready');

        const context=await browser.newContext({javaScriptEnabled:false});
        let browserReceipt;
        try {
            await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
            const page=await context.newPage();
            const response=await page.goto(origin+'/report/browser',{waitUntil:'commit'});
            assert.equal(response.status(),202);
            await page.getByRole('heading',{name:'Stock'}).waitFor();
            assert.equal(await page.locator('li').count(),0);
            for(let i=0;i<3;i++) await release('browser',i);
            await page.getByText('Complete',{exact:true}).waitFor();
            const rows=await page.locator('li').allTextContents();
            assert.deepEqual(rows,['Tea & coffee','<img src=x onerror=alert(1)>','日本']);
            assert.equal(await page.locator('script,img').count(),0);
            browserReceipt={shellBeforeData:true,rows,scriptsAndImages:0};
        } finally {await context.close();}
        await sleep(100);
        const completed=await state('full');
        assert.equal(completed.requestAborts,label==='deno-legacy'?1:0);
        assert.equal(completed.completed,label.startsWith('deno-')?1:0);
        assert.equal((await state('disconnect')).requestAborts,1);
        return {label,version:server.runtime,head:await state('head'),preflightStatus:503,notFound:404,
            earlyResponse,earlyStats,buffered:{bytes:Buffer.byteLength(buffered.body),sha256:createHash('sha256').update(buffered.body).digest('hex')},
            earlyShell:first,complete:completed,completeWire:full.state(),disconnect:await state('disconnect'),
            disconnectWire:drop.state(),noSignalBeforeRelease,noSignalAfterRelease:await state('disconnect-no-signal'),
            browser:browserReceipt,lateFailure:await state('late-failure'),lateWire:bad.state(),
            stderr:server.stderr().split('\n').filter(x=>x.trim()).map(x=>x.replace(/file:\/\/[^ ):]+|\/workspace\/[^ ):]+/g,'<fixture>'))};
    } finally {await server.close();}
}

const results=[];
const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
try {
    for(const args of configs) results.push(await run(browser,...args));
    assert(results.every(r=>r.buffered.sha256===results[0].buffered.sha256));
    console.log(JSON.stringify({nodeClient:process.version,chrome:browser.version(),playwright:'1.64.1',results},null,2));
} finally {await browser.close();}
