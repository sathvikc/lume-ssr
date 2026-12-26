import { h, raw, sequenceResponse } from 'lume-ssr';

const host = '127.0.0.1';
const shell = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Stock</title><h1>Stock</h1><ul>';
const footer = '</ul><p>Complete</p>';
const labels = ['Tea & coffee', '<img src=x onerror=alert(1)>', '日本'];
const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
    'content-security-policy': "default-src 'none'; script-src 'none'" };
const tasks = new Map();
const stats = () => ({ before:0, opens:0, next:0, rows:0, returns:0, released:0, aborts:0, after:0, pending:0, requestAborts:0 });
const largeCount=256;
const largeValue=i=>String(i).padStart(3,'0')+' '+ 'x'.repeat(65532);
const task = (large=false) => ({ stats:stats(), large, gates:labels.map(() => Promise.withResolvers()) });

function cursor(t, signal, failure) {
    const s=t.stats; s.opens++;
    let i=0, closed=false;
    const release=()=>{if(!closed){closed=true;s.released++;}};
    signal.addEventListener('abort',()=>s.aborts++,{once:true});
    return {
        async next() {
            s.next++;
            if(i===(t.large?largeCount:labels.length)){release();return {done:true};}
            const index=i++;
            s.pending++;
            try {
                // This represents a cancellable read. Abort interrupts it.
                if(!t.large||index===0)await new Promise((resolve,reject)=>{
                    const abort=()=>reject(signal.reason);
                    if(signal.aborted) return abort();
                    signal.addEventListener('abort',abort,{once:true});
                    t.gates[index].promise.then(resolve).finally(()=>signal.removeEventListener('abort',abort));
                });
                signal.throwIfAborted();
                if(failure && index===1) throw Error('controlled row failure');
                s.rows++;
                return {value:t.large?largeValue(index):labels[index],done:false};
            } finally {s.pending--;}
        },
        return(){s.returns++;release();return {done:true};}
    };
}
function before(t){t.stats.before++;return shell;}
function after(t){t.stats.after++;return footer;}
function row(value){return h('li',null,value);}
function direct(t,signal,failure) {
    return sequenceResponse(work=>cursor(t,work,failure),{
        before:()=>raw(before(t)),render:row,after:()=>raw(after(t)),signal,status:202,headers
    });
}
// Native zero-high-water-mark control, using exactly the same cursor and renderer.
// The explicit response owns the lifecycle policy; no generic adapter promised.
function native(t,signal,failure) {
    const work=new AbortController(), encoder=new TextEncoder();
    let source,started=false,stopped=false,controller;
    function stop(reason){
        if(stopped)return;
        stopped=true;signal?.removeEventListener('abort',abort);
        work.abort(reason);source?.return();
    }
    function abort(){controller.error(signal.reason);stop(signal.reason);}
    const body=new ReadableStream({
        start(c){controller=c;if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});},
        async pull(c){
            try{
                if(!started){started=true;c.enqueue(encoder.encode(before(t)));return;}
                source??=cursor(t,work.signal,failure);
                const step=await source.next();
                if(stopped)return;
                if(step.done){stopped=true;signal?.removeEventListener('abort',abort);c.enqueue(encoder.encode(after(t)));c.close();}
                else c.enqueue(encoder.encode(String(row(step.value))));
            }catch(error){if(!stopped){c.error(error);stop(error);}}
        },
        cancel:stop
    },{highWaterMark:0});
    return new Response(body,{status:202,headers});
}
const modes={direct,native};
const expected=shell+labels.map(x=>String(row(x))).join('')+footer;

// Independent direct-reader checks run in every host before listening.
for(const make of Object.values(modes)){
    const t=task(), response=make(t,undefined,false);
    if(t.stats.opens!==0||t.stats.before!==0)throw Error('unread source opened');
    const reader=response.body.getReader();
    if(new TextDecoder().decode((await reader.read()).value)!==shell||t.stats.opens!==0||t.stats.next!==0)throw Error('shell acquired cursor');
    await reader.cancel();
    if(t.stats.opens!==0||t.stats.returns!==0||t.stats.after!==0)throw Error('shell cancel acquired cursor');
}

function handler(req){
    const url=new URL(req.url),[kind,mode,id]=url.pathname.slice(1).split('/');
    if(kind==='ready')return new Response('ready');
    if(kind==='buffered')return new Response(expected,{status:202,headers});
    if(kind==='state')return Response.json(tasks.get(id)?.stats??null);
    if(kind==='release'&&req.method==='POST'&&tasks.has(id)){
        tasks.get(id).gates[Number(url.searchParams.get('row'))]?.resolve();return new Response(null,{status:204});
    }
    if(kind!=='report'||!Object.hasOwn(modes,mode)||!id)return new Response('Not found',{status:404});
    const finish=(status,body)=>new Response(req.method==='HEAD'?null:body,{status,headers});
    if(!['GET','HEAD'].includes(req.method))return new Response(null,{status:405,headers:{...headers,Allow:'GET, HEAD'}});
    if(id.endsWith('preflight'))return finish(503,'Unavailable');
    if(tasks.size>=128||tasks.has(id))return finish(503,'Fixture full');
    if(req.method==='HEAD')return finish(202,null);
    const t=task(id.endsWith('large'));tasks.set(id,t);
    req.signal.addEventListener('abort',()=>t.stats.requestAborts++,{once:true});
    return modes[mode](t,id.endsWith('no-signal')?undefined:req.signal,id.endsWith('late'));
}
let port,runtime;
if(globalThis.Bun){const s=Bun.serve({hostname:host,port:0,fetch:handler});port=s.port;runtime=Bun.version;}
else if(globalThis.Deno){const s=Deno.serve({hostname:host,port:0,onListen(){}},handler);port=s.addr.port;runtime=Deno.version.deno;}
else {
    const {createServer}=await import('node:http');
    const {Readable}=await import('node:stream');
    const {pipeline}=await import('node:stream/promises');
    const s=createServer(async(req,res)=>{
        const abort=new AbortController();
        res.on('close',()=>{if(!res.writableFinished)abort.abort(Error('client disconnected'));});
        const response=handler(new Request('http://'+host+req.url,{method:req.method,signal:abort.signal}));
        res.writeHead(response.status,Object.fromEntries(response.headers));
        if(!response.body){res.end();return;}
        try{await pipeline(Readable.fromWeb(response.body),res);}
        catch(error){res.destroy(error);}
    });
    await new Promise(resolve=>s.listen(0,host,resolve));port=s.address().port;runtime=process.version;
}
console.log(JSON.stringify({origin:'http://'+host+':'+port,runtime}));
