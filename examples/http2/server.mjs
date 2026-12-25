import { createServer, constants } from 'node:http2';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { h, raw, renderToString, renderSequence, renderToStream, Suspense } from 'lume-ssr';

const { NGHTTP2_INTERNAL_ERROR, NGHTTP2_NO_ERROR } = constants;
const baseHeaders = {
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
    'content-security-policy': "default-src 'none'; script-src 'none'; base-uri 'none'"
};
const ids=['slow','drop','fast','early','late','late-close','progressive-one','progressive-two'];
function gate(){
    let release;
    const promise=new Promise(resolve=>{release=resolve;});
    return {promise,release};
}
function until(gate,signal){
    signal.throwIfAborted();
    return new Promise((resolve,reject)=>{
        const abort=()=>reject(signal.reason);
        signal.addEventListener('abort',abort,{once:true});
        gate.promise.then(resolve).finally(()=>signal.removeEventListener('abort',abort));
    });
}
const head=raw('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Stock</title></head><body><main>');
const tail=raw('</ul><p>Complete</p></main></body></html>');
const shell=id=>[head,h('h1',null,id),raw('<ul>')];
const row=(id,n)=>h('li',{'data-row':n},id+' '+n+' <&> café '+(id==='slow'?'x'.repeat(8192):''));
const limit=id=>id==='slow'?128:3;

function task(id){
    return {id,gates:{first:gate(),second:gate(),left:gate(),right:gate()},stats:{
        opens:0,next:0,yielded:0,returns:0,finally:0,workAborts:0,requestAborts:0,drainWaits:0,ended:false,reset:null
    }};
}
function sequence(t,signal){
    return renderSequence(work=>{
        const {id,gates,stats}=t;
        stats.opens++;
        work.addEventListener('abort',()=>stats.workAborts++,{once:true});
        async function* report(){
            try{
                if(id==='early')throw Error('Controlled pre-shell failure');
                yield shell(id);
                if(id==='slow'||id==='drop')await until(gates.first,work);
                for(let n=1;n<=limit(id);n++){
                    if(id.startsWith('late')&&n===2){await until(gates.second,work);throw Error('Controlled late failure');}
                    stats.yielded++;yield row(id,n);
                }
                yield tail;
            }finally{stats.finally++;}
        }
        const iterator=report();
        return {
            next(){stats.next++;return iterator.next();},
            return(){stats.returns++;return iterator.return();}
        };
    },{signal});
}
function progressive(t,signal,nonce){
    const region=name=>h(Suspense,{fallback:name+' waiting '+t.id},
        until(t.gates[name],signal).then(()=>t.id+' '+name+' <&>'));
    return renderToStream(()=>h('main',null,h('h1',null,t.id),
        h('section',{'data-region':'left'},region('left')),
        h('section',{'data-region':'right'},region('right'))),{}, {signal,nonce});
}

// Node owns the actual HTTP/2 flow control. Read once before committing the
// status, and await drain before asking the Web Stream for the next chunk.
async function sendStream(stream,body,headers,work,stats,{closeControl=false}={}){
    const reader=body.getReader();
    let committed=false;
    try{
        let part=await reader.read();
        if(stream.closed||stream.destroyed)return;
        stream.respond({':status':200,...headers});committed=true;
        while(!part.done){
            if(!stream.write(part.value)){
                stats.drainWaits++;
                await once(stream,'drain',{signal:work.signal});
            }
            part=await reader.read();
        }
        stats.ended=true;stream.end();
    }catch(error){
        if(stream.closed||stream.destroyed)return;
        if(!committed){
            stream.respond({':status':500,...baseHeaders});
            stats.ended=true;stream.end('Report failed');
        }else{
            // Reset only this stream, not its session. A prior 200 cannot
            // turn into a second status after headers have been sent.
            if(closeControl)stream.close(NGHTTP2_INTERNAL_ERROR); // negative control only
            else stream.destroy(error instanceof Error?error:new Error('Report failed',{cause:error}));
        }
    }finally{
        if(!stats.ended)await reader.cancel().catch(()=>{});
        reader.releaseLock();
    }
}
export async function startServer(){
    const tasks=new Map(ids.map(id=>[id,task(id)]));
    let sessionsOpened=0,heads=0,bufferedRenders=0,active=0;
    const sessions=new Set();
    const server=createServer();
    server.on('session',session=>{
        sessionsOpened++;sessions.add(session);
        session.on('error',()=>{});session.once('close',()=>sessions.delete(session));
    });
    server.on('stream',async(stream,incoming)=>{
        const method=incoming[':method'],path=incoming[':path'];
        // The bounded fixture accepts only predefined paths and GET/HEAD.
        stream.on('error',()=>{});
        const send=(status,text,extra={})=>{
            stream.respond({':status':status,...baseHeaders,...extra});
            stream.end(method==='HEAD'?undefined:text);
        };
        const id=path?.slice(1);
        if(!tasks.has(id)&&id!=='buffered'&&id!=='ready'){send(404,'Not found');return;}
        if(method!=='GET'&&method!=='HEAD'){send(405,'Method not allowed',{allow:'GET, HEAD'});return;}
        if(method==='HEAD'){heads++;send(200);return;}
        if(id==='ready'){send(200,'ready');return;}
        if(id==='buffered'){
            bufferedRenders++;
            send(200,await renderToString(h('p',null,'Buffered <&>')));
            return;
        }
        const t=tasks.get(id),{stats}=t;
        if(stats.opens||stats.ended||t.started){send(409,'Already used');return;}
        t.started=true;active++;
        const work=new AbortController();
        const abort=()=>{
            if(!work.signal.aborted){stats.requestAborts++;work.abort(Error('HTTP/2 stream closed'));}
        };
        stream.once('close',()=>{
            stats.reset=stream.rstCode;
            if(!stats.ended||stream.rstCode!==NGHTTP2_NO_ERROR)abort();
        });
        try{
            if(id.startsWith('progressive')){
                const nonce=randomBytes(16).toString('hex');
                await sendStream(stream,progressive(t,work.signal,nonce),{
                    ...baseHeaders,
                    'content-security-policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; base-uri 'none'"
                },work,stats);
            }else{
                await sendStream(stream,sequence(t,work.signal),baseHeaders,work,stats,{closeControl:id==='late-close'});
            }
        }finally{active--;}
    });
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    return {
        origin:'http://127.0.0.1:'+server.address().port,
        tasks, summary:()=>({sessionsOpened,heads,bufferedRenders,active}),
        close:async()=>{for(const s of sessions)s.destroy();await new Promise(resolve=>server.close(resolve));}
    };
}
