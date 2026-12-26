import assert from 'node:assert/strict';
import { createServer, get } from 'node:http';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import * as adapters from './adapters.mjs';

const [oldRoot, candidateRoot, toolsRoot, chrome] = process.argv.slice(2);
const load = (root, module) => import(pathToFileURL(createRequire(join(root, 'package.json')).resolve(module)).href);
const old = await load(oldRoot, 'lume-ssr'), candidate = await load(candidateRoot, 'lume-ssr');
const jar = await load(toolsRoot, 'jsx-async-runtime');
const { chromium } = await import(pathToFileURL(join(toolsRoot, 'node_modules/playwright/index.mjs')).href);
const shell = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Stock report</title></head><body><main><h1>Stock report</h1><table><caption>Parts</caption><tbody>';
const footer = '</tbody></table><p id="complete">Report complete.</p></main></body></html>';
const labels = ['<img src=x onerror=alert(1)> &copy; 🍵', 'Tea & coffee', '日本'];
const headers = { 'content-security-policy': "default-src 'none'; script-src 'none'", 'cache-control': 'no-store' };
const escape = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const expected = count => shell + labels.slice(0,count).map(x => '<tr><td>'+escape(x)+'</td></tr>').join('') + footer;
const hash = value => createHash('sha256').update(value).digest('hex');
function deferred() { let resolve; const promise = new Promise(yes => { resolve = yes; }); return { resolve, promise }; }
function cursor({ count=3, fail=-1, hold=-1, early=false } = {}) {
    const stats = { opened:0, next:0, returned:0, released:0, aborted:0 };
    const gate = deferred();
    const open = signal => {
        stats.opened++;
        let index=0, closed=false;
        const release = () => { if (!closed) { closed=true; stats.released++; } };
        signal.addEventListener('abort', () => stats.aborted++, { once:true });
        return {
            async next() {
                stats.next++;
                if (early) throw Error('source failure');
                if (index===hold) {
                    await new Promise((resolve,reject) => {
                        const stop = () => reject(signal.reason);
                        if (signal.aborted) stop();
                        else signal.addEventListener('abort',stop,{once:true});
                        gate.promise.then(() => {signal.removeEventListener('abort',stop); resolve();});
                    });
                }
                signal.throwIfAborted();
                if (index===fail) throw Error('source failure');
                if (index===count) { release(); return { done:true }; }
                return { done:false, value:{name:labels[index++]} };
            },
            async return() { stats.returned++; release(); return {done:true}; }
        };
    };
    return { open, stats, release:gate.resolve };
}
function response(engine, source, signal) {
    const api = engine==='legacy' ? old : engine==='jar' ? jar : candidate;
    const h = engine==='jar' ? api.createElement : api.h;
    return adapters[engine](api, source.open, row => h('tr', null, h('td',null,row.name)), shell,footer,signal,headers);
}
async function until(condition) {
    for (let n=0; n<200; n++) { if(condition()) return; await delay(10); }
    assert.fail('condition not met');
}
const evidence={ node:process.version, outputs:[], demand:{}, http:[] };
for (const engine of ['legacy','composed','native','jar']) {
    for (const count of [0,1,3]) {
        const source=cursor({count});
        const output=await response(engine,source,new AbortController().signal).text();
        assert.equal(output,expected(count),engine+' bytes');
        assert.deepEqual(source.stats,{opened:1,next:count+1,returned:0,released:1,aborted:0});
        evidence.outputs.push({engine,count,bytes:Buffer.byteLength(output),sha256:hash(output)});
    }
    const source=cursor(), controller=new AbortController(), stream=response(engine,source,controller.signal);
    await delay(30);
    const unread={...source.stats};
    const reader=stream.body.getReader();
    const first=await reader.read();
    await delay(30);
    const firstRead={...source.stats};
    const remainder=[];
    for (let step=await reader.read(); !step.done; step=await reader.read()) remainder.push(step.value);
    const bytes=Buffer.concat([first.value,...remainder]);
    assert.equal(bytes.toString(),expected(3));
    if (engine==='legacy' || engine==='composed') {
        assert.equal(unread.opened,0);
        assert.equal(firstRead.opened,0);
    }
    evidence.demand[engine]={unread,firstRead,final:source.stats};
}
// Cooperative source with an outstanding read that settles only when released.
// Compare direct return with a generator whose return queues behind next().
evidence.pendingReturn={};
for (const mode of ['generator','direct']) {
    const gate=deferred(), entered=deferred();
    let returns=0;
    const open=()=>({
        async next(){entered.resolve();await gate.promise;return {done:false,value:{name:'held'}};},
        async return(){returns++;return {done:true};}
    });
    const stream=mode==='direct'
        ? candidate.renderSequence(open,{render: row=>row.name})
        : old.renderSequence(async function*(){
            const cursor=open();
            try { yield (await cursor.next()).value.name; }
            finally { await cursor.return(); }
        });
    const reader=stream.getReader();
    const pending=reader.read();
    await entered.promise;
    let canceled=false;
    const cancel=reader.cancel().then(()=>{canceled=true;});
    await delay(30);
    evidence.pendingReturn[mode]={returnedBeforeNextSettled:returns,canceledBeforeNextSettled:canceled};
    assert.equal(returns,mode==='direct'?1:0);
    assert.equal(canceled,mode==='direct');
    gate.resolve();
    await cancel;
    await pending;
    assert.equal(returns,1);
}
const records=new Map();
const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://localhost');
    const engine=url.searchParams.get('engine')??'composed';
    const status=202;
    const send=(code,text)=>{res.writeHead(code,{'content-type':'text/html; charset=utf-8',...headers});res.end(req.method==='HEAD'?undefined:text);};
    if(url.searchParams.has('preflight')) return send(503,'Preflight failed');
    if(req.method==='HEAD') return send(status,'');
    if(req.method!=='GET') return send(405,'Not allowed');
    if(url.pathname!=='/report') return send(404,'Not found');
    const source=cursor({count:Number(url.searchParams.get('count')??3),fail:Number(url.searchParams.get('fail')??-1),hold:Number(url.searchParams.get('hold')??-1)});
    records.set(url.searchParams.get('id'),source);
    const work=new AbortController();
    const onClose=()=>{if(!res.writableFinished) work.abort(Error('disconnect'));};
    res.on('close',onClose);
    let reader;
    try {
        const output=url.searchParams.has('early')
            ? candidate.sequenceResponse(source.open,{before(){throw Error('shell failure');},render:row=>row.name,status,headers,signal:work.signal})
            : response(engine,source,work.signal);
        reader=output.body.getReader();
        let part=await reader.read();
        res.writeHead(output.status,Object.fromEntries(output.headers));
        while(!part.done) {
            if (!res.write(part.value)) await once(res,'drain',{signal:work.signal});
            part=await reader.read();
        }
        res.end();
    } catch(error) {
        if(!res.headersSent&&!res.destroyed) send(500,'Early render failure');
        else if(!res.destroyed) res.destroy(error);
    } finally {
        res.off('close',onClose);
        try { await reader?.cancel(); } catch {}
        reader?.releaseLock();
    }
});
server.listen(0,'127.0.0.1'); await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;
async function wire(path, onData) {
    return new Promise((resolve,reject)=>{
        get(origin+path,res=>{
            const chunks=[];let settled=false;
            const done=clean=>{if(!settled){settled=true;resolve({status:res.statusCode,body:Buffer.concat(chunks).toString(),clean,headers:res.headers});}};
            res.on('data',chunk=>{chunks.push(chunk);onData?.(Buffer.concat(chunks));});
            res.on('end',()=>done(true));res.on('aborted',()=>done(false));res.on('error',()=>done(false));
        }).on('error',reject);
    });
}
let browser;
try {
    for(const engine of ['legacy','composed','native','jar']) {
        const result=await wire('/report?engine='+engine+'&id='+engine+'-ok');
        assert.equal(result.status,202);assert.equal(result.body,expected(3));assert.equal(result.clean,true);
        assert.equal(result.headers['content-security-policy'],headers['content-security-policy']);
        const late=await wire('/report?engine='+engine+'&id='+engine+'-late&fail=1&hold=1', body => { if(body.length>=shell.length) records.get(engine+'-late').release(); });
        assert.equal(late.status,202);assert.equal(late.clean,false);assert.ok(!late.body.includes('id="complete"'));
        await until(()=>records.get(engine+'-late').stats.released===1);
        evidence.http.push({engine,complete:hash(result.body),late:{bytes:Buffer.byteLength(late.body),clean:late.clean,stats:records.get(engine+'-late').stats}});
    }
    const head=await fetch(origin+'/report?id=head',{method:'HEAD'});
    assert.equal(head.status,202);assert.equal(await head.text(),'');assert.ok(!records.has('head'));
    const pre=await wire('/report?id=pre&preflight=1');assert.equal(pre.status,503);assert.ok(!records.has('pre'));
    const early=await wire('/report?id=early&early=1');assert.equal(early.status,500);assert.equal(records.get('early').stats.opened,0);
    await new Promise((resolve,reject)=>{
        get(origin+'/report?id=disconnect&hold=0',res=>{
            res.once('data',async chunk=>{
                try {
                    assert.equal(chunk.toString(),shell);
                    await until(()=>records.get('disconnect').stats.next===1);
                    res.destroy();
                    resolve();
                } catch(error){reject(error);}
            });
        }).on('error',reject);
    });
    await until(()=>records.get('disconnect').stats.released===1);
    assert.deepEqual(records.get('disconnect').stats,{opened:1,next:1,returned:1,released:1,aborted:1});
    evidence.disconnect=records.get('disconnect').stats;
    browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    const context=await browser.newContext({javaScriptEnabled:false});
    const page=await context.newPage();
    const navigation=await page.goto(origin+'/report?id=browser&hold=0',{waitUntil:'commit'});
    assert.equal(navigation.status(),202);
    await page.locator('h1').waitFor({state:'visible'});
    assert.equal(await page.locator('h1').innerText(),'Stock report');
    assert.equal(await page.locator('tbody tr').count(),0);
    assert.equal(await page.locator('#complete').count(),0);
    records.get('browser').release();
    await page.locator('#complete').waitFor({state:'visible'});
    assert.deepEqual(await page.locator('tbody tr td').allTextContents(),labels);
    assert.equal(await page.locator('img,script,[onerror]').count(),0);
    evidence.browser={version:browser.version(),js:false,heldRows:0,finalRows:3,complete:true};
    await context.close();
} finally {
    await browser?.close();
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
}
console.log(JSON.stringify(evidence,null,2));
