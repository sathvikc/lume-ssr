import assert from 'node:assert/strict';
import { orderedReport, bufferedReport, shell, tail } from './report.mjs';
import { createCursor } from './fixture.mjs';

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(predicate) {
    const start=performance.now();
    while(!predicate()){
        if(performance.now()-start>4000)throw Error('Timed out waiting for portable cursor');
        await sleep(10);
    }
}

const cursor=createCursor({count:10});
const stream=orderedReport(cursor.openRows);
await sleep(15);
assert.equal(cursor.stats.opened,0);
const reader=stream.getReader();
assert.equal(new TextDecoder().decode((await reader.read()).value),shell);
await sleep(15);
assert.equal(cursor.stats.requested,0);
await reader.read();
assert.equal(cursor.stats.yielded,1);
await reader.cancel();
assert.equal(cursor.stats.released,1);
assert.equal(cursor.stats.aborted,1);
const expected=await bufferedReport(createCursor({count:100}).openRows);
const actual=await Promise.all([100,23,5,0].map(count=>
    new Response(orderedReport(createCursor({count}).openRows)).text()));
assert.equal(actual[0],expected);
for(let i=1;i<actual.length;i++){
    assert.equal(actual[i],await bufferedReport(createCursor({count:[100,23,5,0][i]}).openRows));
    assert.ok(actual[i].endsWith(tail));
}
const abort=new AbortController();
abort.abort(new Error('pre-abort'));
const pre=createCursor({count:1});
await assert.rejects(orderedReport(pre.openRows,{signal:abort.signal}).getReader().read(),/pre-abort/);
assert.equal(pre.stats.opened,0);

// The acquisition/cancel handshake is required across Web Stream implementations.
let cancelledReader, cancelPromise, cancelResolved=false, returnCalls=0, nextCalls=0;
let permitReturn;
const gate=new Promise(resolve=>{permitReturn=resolve;});
cancelledReader=orderedReport(()=>{
    cancelPromise=cancelledReader.cancel('cancel during acquisition').then(()=>{cancelResolved=true;});
    return {
        [Symbol.asyncIterator](){return this;},
        next(){++nextCalls;return {done:true};},
        async return(){++returnCalls;await gate;return {done:true};}
    };
}).getReader();
await cancelledReader.read();
assert.equal((await cancelledReader.read()).done,true);
await until(()=>returnCalls===1);
await sleep(10);
assert.equal(cancelResolved,false);
assert.equal(nextCalls,0);
permitReturn();
await cancelPromise;
assert.equal(returnCalls,1);

const bufferedAbort=new AbortController();
const bufferedFailure=new Error('abort while acquiring buffered cursor');
let bufferedReturns=0,bufferedNexts=0;
await assert.rejects(bufferedReport(()=>{
    bufferedAbort.abort(bufferedFailure);
    return {
        [Symbol.asyncIterator](){return this;},
        next(){++bufferedNexts;return {done:true};},
        return(){++bufferedReturns;return {done:true};}
    };
},{signal:bufferedAbort.signal}),error=>error===bufferedFailure);
assert.equal(bufferedNexts,0);
assert.equal(bufferedReturns,1);
console.log('Portable Web Streams, Response, concurrent cursors, cancellation and acquisition cleanup passed');

const engine=globalThis.Bun?'bun':globalThis.Deno?'deno':'node';
if(engine!=='node'){
    let latest;
    const handler=request=>{
        const slow=new URL(request.url).searchParams.has('slow');
        latest=createCursor({count:slow?16:3,delay:slow?650:10});
        return new Response(orderedReport(latest.openRows,{signal:request.signal}),{
            headers:{'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; script-src 'none'"}
        });
    };
    const server=engine==='bun'
        ? Bun.serve({hostname:'127.0.0.1',port:0,fetch:handler})
        : Deno.serve({hostname:'127.0.0.1',port:0,onListen(){}},handler);
    const origin='http://127.0.0.1:'+(engine==='bun'?server.port:server.addr.port);
    try{
        const response=await fetch(origin);
        const html=await response.text();
        assert.equal(html,await bufferedReport(createCursor({count:3}).openRows));
        assert.equal(latest.stats.released,1);
        const delayed=await fetch(origin+'/?slow=1');
        const active=latest;
        const body=delayed.body.getReader();
        await body.read();
        await until(()=>active.stats.requested===1);
        await body.cancel();
        await until(()=>active.stats.released===1);
        assert.equal(active.stats.aborted,1);
        assert.equal(active.stats.yielded,0);
        console.log(engine,'native Fetch HTTP and observed cancellation passed',JSON.stringify(active.stats));
    }finally{
        if(engine==='bun')await server.stop(true);
        else await server.shutdown();
    }
}

