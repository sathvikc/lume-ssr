import assert from 'node:assert/strict';
import { connect,constants } from 'node:http2';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { startServer } from './server.mjs';
import { h, Suspense, renderToStream } from 'lume-ssr';

const app=await startServer();
const session=connect(app.origin,{settings:{initialWindowSize:16384}});
let sessionErrors=0,goaways=0;
session.on('error',()=>sessionErrors++);
session.on('goaway',()=>goaways++);
const deadline=setTimeout(()=>session.destroy(Error('Verification timed out')),15000);
const hash=b=>createHash('sha256').update(b).digest('hex');
const receipts={};
async function eventually(condition,label){
    for(let i=0;i<200;i++){if(condition())return;await sleep(10);}
    throw Error('Timed out: '+label);
}
function open(path,method='GET'){
    const stream=session.request({':method':method,':path':path});
    const chunks=[];let headers,streamId,error=null,ended=false,closed=false;
    stream.on('response',value=>{headers=value;streamId=stream.id;});
    stream.on('data',value=>chunks.push(value));
    stream.on('end',()=>ended=true);
    stream.on('error',e=>error=e.code??e.name);
    const done=new Promise(resolve=>stream.once('close',()=>{closed=true;resolve();}));
    stream.end();
    return {stream,done,closed:()=>closed,body:()=>Buffer.concat(chunks),
        text:()=>Buffer.concat(chunks).toString(),headers:()=>headers,
        result:()=>({streamId,status:headers?.[':status'],rstCode:stream.rstCode,error,ended,bytes:Buffer.concat(chunks).length,sha256:hash(Buffer.concat(chunks))})};
}
const stats=id=>app.tasks.get(id).stats;
const release=(id,name)=>app.tasks.get(id).gates[name].release();
function checkHeaders(response,status,progressive=false){
    const h=response.headers();
    assert.equal(h[':status'],status);
    assert.equal(h['content-type'],'text/html; charset=utf-8');
    assert.equal(h['cache-control'],'no-store');
    for(const key of ['connection','keep-alive','transfer-encoding','upgrade','proxy-connection'])assert.equal(h[key],undefined,key);
    if(!progressive)assert.match(h['content-security-policy'],/script-src 'none'/);
}
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const header=id=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Stock</title></head><body><main><h1>'+id+'</h1><ul>';
const row=(id,n)=>'<li data-row="'+n+'">'+esc(id+' '+n+' <&> café '+(id==='slow'?'x'.repeat(8192):''))+'</li>';
const complete=id=>header(id)+Array.from({length:id==='slow'?128:3},(_,i)=>row(id,i+1)).join('')+'</ul><p>Complete</p></main></body></html>';
async function success(client,id,wanted){
    await client.done;checkHeaders(client,200);
    assert.equal(client.text(),wanted);
    const result=client.result();
    assert.equal(result.rstCode,constants.NGHTTP2_NO_ERROR);
    assert.equal(result.error,null);assert(result.ended);
    receipts[id]=result;
}
async function referenceProgress(id){
    let left,right;
    const a=new Promise(resolve=>left=resolve),b=new Promise(resolve=>right=resolve);
    const reader=renderToStream(()=>h('main',null,h('h1',null,id),
        h('section',{'data-region':'left'},h(Suspense,{fallback:'left waiting '+id},a)),
        h('section',{'data-region':'right'},h(Suspense,{fallback:'right waiting '+id},b))),{}, {nonce:'NONCE'}).getReader();
    const parts=[(await reader.read()).value];
    right(id+' right <&>');parts.push((await reader.read()).value);
    left(id+' left <&>');parts.push((await reader.read()).value);
    assert((await reader.read()).done);
    return Buffer.concat(parts).toString();
}
async function progress(client,id,other){
    await eventually(()=>client.text().includes('right waiting '+id),'progressive shell '+id);
    checkHeaders(client,200,true);
    const nonce=/script-src 'nonce-([0-9a-f]+)'/.exec(client.headers()['content-security-policy'])[1];
    assert.match(client.text(),new RegExp('nonce="'+nonce+'"'));
    release(id,'right');
    await eventually(()=>client.text().includes(id+' right &lt;&amp;&gt;'),'right patch '+id);
    assert.doesNotMatch(client.text(),new RegExp(id+' left &lt;'));
    release(id,'left');
    await client.done;
    const html=client.text();
    assert.match(html,new RegExp(id+' left &lt;&amp;&gt;'));
    assert(!html.includes(other));
    assert.deepEqual([...html.matchAll(/<script nonce="([^"]+)"/g)].map(m=>m[1]),[nonce,nonce,nonce]);
    assert.equal(client.result().rstCode,0);
    const normalized=html.replaceAll(nonce,'NONCE');
    assert.equal(normalized,await referenceProgress(id));
    const {sha256:randomHash,...result}=client.result();
    receipts[id]={...result,normalizedSHA256:hash(Buffer.from(normalized)),nonceIsolated:true,rightBeforeLeft:true};
    return nonce;
}
try{
    await once(session,'connect');
    // Wait until the small receive window has been acknowledged.
    await eventually(()=>session.localSettings.initialWindowSize===16384,'HTTP/2 settings');
    const head=open('/slow','HEAD');await success(head,'head','');
    assert.equal(stats('slow').opens,0);
    const missing=open('/missing');await missing.done;checkHeaders(missing,404);
    const method=open('/ready','POST');await method.done;checkHeaders(method,405);assert.equal(method.headers().allow,'GET, HEAD');
    receipts.missing=missing.result();receipts.method=method.result();

    const slow=open('/slow'),drop=open('/drop'),late=open('/late'),lateClose=open('/late-close');
    await eventually(()=>slow.text().includes('<ul>')&&drop.text().includes('<ul>')&&late.text().includes('late 1')&&lateClose.text().includes('late-close 1'),'ordered shells and late first row');
    assert.equal(slow.text(),header('slow'));slow.stream.pause();
    release('slow','first');
    await eventually(()=>stats('slow').drainWaits>0,'paused stream drain wait');
    await sleep(100);
    const paused=stats('slow').yielded;
    assert(paused>0&&paused<128,'paused stream did not exhaust source');
    assert(!slow.closed());

    // Cancel one stream, while other independent streams use the same session.
    drop.stream.close(constants.NGHTTP2_CANCEL);
    await drop.done;
    await eventually(()=>stats('drop').finally===1,'canceled source cleanup');
    checkHeaders(drop,200);assert.equal(drop.text(),header('drop'));
    assert.equal(drop.result().rstCode,constants.NGHTTP2_CANCEL);
    assert.equal(stats('drop').returns,1);assert.equal(stats('drop').workAborts,1);assert.equal(stats('drop').requestAborts,1);
    receipts.drop=drop.result();

    const buffered=open('/buffered'),fast=open('/fast'),early=open('/early');
    const p1=open('/progressive-one'),p2=open('/progressive-two');
    await success(buffered,'buffered','<p>Buffered &lt;&amp;&gt;</p>');
    await success(fast,'fast',complete('fast'));
    await early.done;checkHeaders(early,500);assert.equal(early.text(),'Report failed');
    assert.equal(early.result().rstCode,0);receipts.early=early.result();

    // Out-of-order swaps on separate streams, with different nonce policies.
    const [nonce1,nonce2]=await Promise.all([
        progress(p1,'progressive-one','progressive-two'),
        progress(p2,'progressive-two','progressive-one')
    ]);
    assert.notEqual(nonce1,nonce2);

    release('late','second');await late.done;checkHeaders(late,200);
    assert.equal(late.result().rstCode,constants.NGHTTP2_INTERNAL_ERROR);
    assert.equal(late.text(),header('late')+row('late',1));
    assert.equal(late.result().error,'ERR_HTTP2_STREAM_ERROR');assert.equal(late.result().ended,false);
    receipts.late=late.result();
    release('late-close','second');await lateClose.done;checkHeaders(lateClose,200);
    assert.equal(lateClose.text(),header('late-close')+row('late-close',1));
    // In this actual Node build close(2) reports a reset server-side but the
    // client observed a clean END_STREAM with a truncated response.
    assert.equal(lateClose.result().rstCode,0);assert.equal(lateClose.result().ended,true);
    assert.equal(lateClose.result().error,null);
    receipts.lateCloseControl=lateClose.result();

    // Other streams finished while the slow one remained paused.
    assert(!slow.closed());assert(stats('slow').yielded<128);
    const beforeResume=stats('slow').yielded;
    slow.stream.resume();await success(slow,'slow',complete('slow'));
    await eventually(()=>app.summary().active===0,'server cleanup');
    for(const id of ['slow','fast','drop','early','late','late-close']){
        assert.equal(stats(id).opens,1);assert.equal(stats(id).finally,1);
        assert.equal(stats(id).returns,['drop','early','late','late-close'].includes(id)?1:0,id);
    }
    assert.equal(stats('slow').yielded,128);
    assert.equal(stats('fast').yielded,3);
    assert.equal(stats('slow').workAborts,0);
    assert.equal(stats('fast').requestAborts,0);
    assert.equal(stats('late').workAborts,1);
    assert.equal(stats('late').reset,constants.NGHTTP2_INTERNAL_ERROR);
    assert.equal(stats('late-close').reset,constants.NGHTTP2_INTERNAL_ERROR);
    assert.equal(stats('drop').reset,constants.NGHTTP2_CANCEL);
    const ready=open('/ready');await success(ready,'ready','ready');
    assert.equal(app.summary().sessionsOpened,1);
    const streamIds=Object.values(receipts).map(r=>r.streamId);
    assert(streamIds.every(id=>Number.isInteger(id)&&id%2===1));
    assert.equal(new Set(streamIds).size,streamIds.length);
    assert.equal(sessionErrors,0);assert.equal(goaways,0);
    console.log(JSON.stringify({node:process.version,receiveWindow:session.localSettings.initialWindowSize,
        session:app.summary(),paused:{rowsAtObservation:paused,rowsBeforeResume:beforeResume,otherStreamsFinished:true},
        receipts,streams:Object.fromEntries([...app.tasks].map(([id,t])=>[id,t.stats])),sessionErrors,goaways},null,2));
}finally{
    clearTimeout(deadline);session.destroy();await app.close();
}
