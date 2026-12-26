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
const file=fileURLToPath(new URL('./direct-server.mjs',import.meta.url));
const configs=[
    ['node',process.execPath,[file]],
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

async function run(browser,label,command,args){
    const server=await start(command,args),origin=server.origin;
    const state=(mode,id)=>fetch(origin+'/state/'+mode+'/'+id).then(r=>r.json());
    const release=(mode,id,row)=>fetch(origin+'/release/'+mode+'/'+id+'?row='+row,{method:'POST'}).then(r=>assert.equal(r.status,204));
    const open=async(mode,id)=>{
        const r=wire(origin+'/report/'+mode+'/'+id);
        await deadline(r.opened,id+' headers');
        await eventually(()=>r.text().includes('<h1>Stock</h1>'),id+' shell');
        assert.equal(r.status(),202);
        return r;
    };
    const waitState=(mode,id,predicate)=>eventually(async()=>{const s=await state(mode,id);return s&&predicate(s)?s:null;},id+' state');
    try{
        const buffer=await fetch(origin+'/buffered'),expected=await buffer.text();
        const results=[];
        for(const mode of ['direct','native']){
            const id=name=>mode+'-'+name,path=name=>origin+'/report/'+mode+'/'+id(name);
            for(const [name,status] of [['head',202],['preflight',503]]){
                const head=await fetch(path(name),{method:'HEAD'});
                assert.equal(head.status,status);assert.equal(await head.text(),'');assert.equal(await state(mode,id(name)),null);
            }
            const preflight=await fetch(path('preflight'));assert.equal(preflight.status,503);assert.equal(await state(mode,id('preflight')),null);
            const full=await open(mode,id('full'));
            const held=await waitState(mode,id('full'),s=>s.pending===1);
            assert.equal(held.next,1);assert.equal(held.rows,0);assert.equal(held.after,0);
            await release(mode,id('full'),1);await sleep(80);assert.doesNotMatch(full.text(),/<li>/);
            await release(mode,id('full'),0);
            await eventually(()=>full.text().includes('&lt;img'),'ordered rows');
            const middle=await waitState(mode,id('full'),s=>s.pending===1&&s.next===3);
            assert.equal(middle.rows,2);assert.doesNotMatch(full.text(),/日本|Complete/);
            full.pause();await release(mode,id('full'),2);full.resume();
            await eventually(()=>full.state().ended,'complete');
            assert.equal(full.text(),expected);assert.equal(full.state().complete,true);
            const success=await waitState(mode,id('full'),s=>s.after===1);
            assert.deepEqual([success.opens,success.next,success.rows,success.returns,success.released,success.aborts,success.after,success.pending],[1,4,3,0,1,0,1,0]);
            const large=await open(mode,id('large'));
            await waitState(mode,id('large'),s=>s.pending===1);
            large.pause();
            await release(mode,id('large'),0);
            // Measure transport read-ahead while client consumption is paused.
            let paused=await state(mode,id('large'));
            for(let i=0;i<30;i++){
                await sleep(100);
                const current=await state(mode,id('large'));
                if(current.rows===paused.rows&&i>=2){paused=current;break;}
                paused=current;
            }
            large.resume();
            await eventually(()=>large.state().ended,'large completion');
            const largeExpected=expected.slice(0,expected.indexOf('<li>'))+
                Array.from({length:256},(_,i)=>'<li>'+String(i).padStart(3,'0')+' '+ 'x'.repeat(65532)+'</li>').join('')+'</ul><p>Complete</p>';
            assert.equal(large.text(),largeExpected);assert.equal(large.state().complete,true);
            const largeFinal=await waitState(mode,id('large'),s=>s.after===1);
            assert.deepEqual([largeFinal.next,largeFinal.rows,largeFinal.returns,largeFinal.released,largeFinal.aborts],[257,256,0,1,0]);
            const backpressure={pausedRows:paused.rows,completeRows:largeFinal.rows,bytes:Buffer.byteLength(largeExpected),sha256:createHash('sha256').update(largeExpected).digest('hex')};
            const disconnect=[];
            for(const name of ['disconnect','disconnect-no-signal']){
                const r=await open(mode,id(name));await waitState(mode,id(name),s=>s.pending===1);r.destroy();
                // Cancellation must finish while gate remains held, not after an external release.
                let stopped;
                try{stopped=await waitState(mode,id(name),s=>s.released===1&&s.pending===0);}
                catch{const observed=await state(mode,id(name));for(let i=0;i<3;i++)await release(mode,id(name),i);disconnect.push({name,heldCleanup:false,observed});continue;}
                assert.deepEqual([stopped.opens,stopped.next,stopped.rows,stopped.returns,stopped.released,stopped.aborts,stopped.after],[1,1,0,1,1,1,0]);
                disconnect.push({name,heldCleanup:true,stopped});
            }
            const late=await open(mode,id('late'));
            await waitState(mode,id('late'),s=>s.pending===1);
            await release(mode,id('late'),0);
            await eventually(()=>late.text().includes('Tea &amp; coffee'),'first row');
            await release(mode,id('late'),1);
            await eventually(()=>finished(late.state()),'late failure');
            const failure=await waitState(mode,id('late'),s=>s.released===1&&s.pending===0);
            assert.equal(late.state().complete,false);assert.doesNotMatch(late.text(),/Complete|日本/);
            assert.deepEqual([failure.next,failure.rows,failure.returns,failure.released,failure.aborts,failure.after],[2,1,1,1,1,0]);
            const context=await browser.newContext({javaScriptEnabled:false});
            let browserReceipt;
            try{
                await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
                const page=await context.newPage();
                assert.equal((await page.goto(path('browser'),{waitUntil:'commit'})).status(),202);
                await page.getByRole('heading',{name:'Stock'}).waitFor();
                assert.equal(await page.locator('li').count(),0);
                for(let i=0;i<3;i++)await release(mode,id('browser'),i);
                await page.getByText('Complete',{exact:true}).waitFor();
                const rows=await page.locator('li').allTextContents();
                assert.deepEqual(rows,['Tea & coffee','<img src=x onerror=alert(1)>','日本']);
                assert.equal(await page.locator('script,img').count(),0);
                browserReceipt={shellBeforeData:true,rows,scriptsAndImages:0};
            }finally{await context.close();}
            // Re-read terminal counters to catch duplicate return or later abort.
            await sleep(100);
            const terminal=await state(mode,id('full'));
            assert.equal(terminal.returns,0);assert.equal(terminal.aborts,0);
            for(const item of disconnect.filter(x=>x.heldCleanup)){
                const final=await state(mode,id(item.name));
                assert.equal(final.returns,1);assert.equal(final.released,1);assert.equal(final.aborts,1);
            }
            assert.equal((await fetch(origin+'/ready')).status,200);
            results.push({mode,held,middle,terminal,backpressure,disconnect,late:{failure,wire:late.state()},browser:browserReceipt});
        }
        return {host:label,version:server.runtime,bytes:Buffer.byteLength(expected),sha256:createHash('sha256').update(expected).digest('hex'),results};
    }finally{await server.close();}
}
const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
try{
    const results=[];
    for(const config of configs)results.push(await run(browser,...config));
    assert(results.every(r=>r.sha256===results[0].sha256));
    console.log(JSON.stringify({nodeClient:process.version,chrome:browser.version(),results},null,2));
}finally{await browser.close();}
