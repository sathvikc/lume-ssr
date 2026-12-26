import { createServer } from 'node:http';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { constants, createGzip } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { h, raw, sequenceResponse } from 'lume-ssr';

export const shell = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Stock report</title></head><body><main><h1>Stock report</h1><table><caption>Parts</caption><tbody>';
export const tail = '</tbody></table><p id="complete">Report complete.</p></main></body></html>';
const headers = { 'content-type':'text/html; charset=utf-8', 'content-security-policy':"default-src 'none'; script-src 'none'", 'cache-control':'no-store', vary:'Accept-Encoding' };
export const modes = ['identity','gzip-default','gzip-flush'];

// Deterministic synthetic data; never use this generator for secrets.
export function rowText(index, size=0) {
    const text = index === 0 ? '<img src=x onerror=alert(1)> &copy; 🍵' : 'Workshop supplies & tools 日本 ' + index;
    if (!size) return text;
    let bits = (index + 1) * 1234567;
    const bytes = Buffer.alloc(size);
    for (let i=0; i<size; i++) {
        bits ^= bits << 13; bits ^= bits >>> 17; bits ^= bits << 5;
        bytes[i] = bits;
    }
    return text + ' ' + bytes.toString('base64');
}
function gate() {
    let release;
    const promise = new Promise(resolve => { release=resolve; });
    return { promise, release };
}
function wait(gate, signal) {
    signal.throwIfAborted();
    return new Promise((resolve,reject)=>{
        const abort=()=>reject(signal.reason);
        signal.addEventListener('abort',abort,{once:true});
        gate.promise.then(resolve).finally(()=>signal.removeEventListener('abort',abort));
    });
}
function source({count,size,held,fail}) {
    const hold=gate();
    const stats={opened:0,next:0,yielded:0,returned:0,released:0,aborted:0,drains:0,finished:false};
    function open(signal) {
        stats.opened++;
        let index=0,closed=false;
        const close=()=>{if(!closed){closed=true;stats.released++;hold.release();}};
        signal.addEventListener('abort',()=>stats.aborted++,{once:true});
        return {
            async next() {
                stats.next++;
                if(held&&index===0) await wait(hold,signal);
                signal.throwIfAborted();
                if(index===fail) throw Error('controlled cursor failure');
                if(index===count){close();return {done:true};}
                const text=rowText(index++,size);
                stats.yielded++;
                return {done:false,value:text};
            },
            async return(){stats.returned++;close();return {done:true};}
        };
    }
    return {open,stats,release:hold.release};
}

export async function startServer() {
    const tasks = new Map();
    const server = createServer(async (req,res)=>{
        const url=new URL(req.url,'http://localhost');
        const mode=url.pathname.slice(1);
        const finish=(status,meta,body)=>{
            res.writeHead(status,meta);
            res.end(req.method==='HEAD'?undefined:body);
        };
        if(!modes.includes(mode))return finish(404,{});
        if(req.method!=='GET'&&req.method!=='HEAD')return finish(405,{...headers,allow:'GET, HEAD'});
        // Explicit fixture routes, not general HTTP content negotiation.
        const coded=mode!=='identity';
        if(coded && !(req.headers['accept-encoding']??'').split(',').some(value=>value.trim().toLowerCase()==='gzip'))return finish(406,headers);
        const meta={...headers,...(coded?{'content-encoding':'gzip'}:{})};
        if(url.searchParams.has('preflight'))return finish(503,headers,'Report unavailable');
        const id=url.searchParams.get('id')??'demo';
        if(tasks.size>=128)return finish(503,headers,'Fixture full');
        // HEAD follows the same deterministic status and representation
        // choices as GET, but never acquires or creates a cursor.
        if(req.method==='HEAD')return finish(200,meta);
        const large=url.searchParams.has('large');
        const task=source({count:large?256:32,size:large?65536:0,held:url.searchParams.has('hold'),fail:url.searchParams.has('fail')?0:-1});
        tasks.set(id,task);
        const controller=new AbortController();
        const close=()=>{if(!res.writableFinished)controller.abort(Error('HTTP client disconnected'));};
        res.on('close',close);
        res.on('drain',()=>task.stats.drains++);
        try {
            const response=sequenceResponse(task.open,{
                before:()=>raw(shell), render:text=>h('tr',null,h('td',null,text)),
                after:()=>raw(tail), signal:controller.signal,headers:meta
            });
            res.writeHead(response.status,Object.fromEntries(response.headers));
            const body=Readable.fromWeb(response.body);
            // Native pipelines propagate backpressure and transport errors.
            // Explicit sync flushing trades compression ratio for early decode.
            if(coded){
                const gzip=createGzip(mode==='gzip-flush'?{flush:constants.Z_SYNC_FLUSH}:{});
                await pipeline(body,gzip,res,{signal:controller.signal});
            }else await pipeline(body,res,{signal:controller.signal});
            task.stats.finished=true;
        } catch(error) {
            if(!res.destroyed) res.destroy(error);
        } finally {
            res.off('close',close);
        }
    });
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    return {origin:'http://127.0.0.1:'+server.address().port,tasks,async close(){
        server.closeAllConnections();
        await new Promise(resolve=>server.close(resolve));
    }};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { origin } = await startServer();
    console.log(origin + '/gzip-flush');
}
