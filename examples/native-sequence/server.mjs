import { h, raw, renderSequence, htmlResponse } from 'lume-ssr';

const host = '127.0.0.1';
const header = raw('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Stock</title></head><body><h1>Stock</h1><ul>');
const footer = raw('</ul><p>Complete</p></body></html>');
const labels = ['Tea & coffee', '<img src=x onerror=alert(1)>', '日本'];
const row = value => h('li', null, value);
const routes = new Map();
const headers = {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': "default-src 'none'; script-src 'none'; base-uri 'none'",
    'cache-control': 'no-store'
};

function deferred() {
    let release;
    const promise = new Promise(resolve => { release = resolve; });
    return { promise, release };
}
function wait(gate, signal) {
    if (signal.aborted) return Promise.reject(signal.reason);
    return new Promise((resolve, reject) => {
        const abort = () => reject(signal.reason);
        signal.addEventListener('abort', abort, { once: true });
        gate.promise.then(resolve).finally(() => signal.removeEventListener('abort', abort));
    });
}
function newTask(req, info) {
    const gates = [deferred(), deferred(), deferred()];
    const stats = { opens:0, next:0, returns:0, finally:0, workAborts:0, requestAborts:0, completed:0 };
    req.signal.addEventListener('abort', () => stats.requestAborts++, { once: true });
    info?.completed?.then(() => stats.completed++).catch(() => {});
    return { gates, stats };
}

function report(task, signal, failure) {
    return renderSequence(workSignal => {
        const { stats, gates } = task;
        stats.opens++;
        workSignal.addEventListener('abort', () => stats.workAborts++, { once: true });
        async function* rows() {
            try {
                if (failure==='early-failure') throw Error('controlled early failure');
                yield header;
                for (let i=0; i<labels.length; i++) {
                    await wait(gates[i], workSignal);
                    if (failure==='late-failure' && i===1) throw Error('controlled late failure');
                    yield row(labels[i]);
                }
                yield footer;
            } finally {
                stats.finally++;
            }
        }
        const generator = rows();
        return {
            next() { stats.next++; return generator.next(); },
            return() { stats.returns++; return generator.return(); }
        };
    }, { signal });
}

async function handler(req, info) {
    const url = new URL(req.url), [kind,id] = url.pathname.slice(1).split('/');
    // Local fixture controls only. Never expose these routes in an application.
    if (kind==='state' && routes.has(id)) return Response.json(routes.get(id).stats);
    if (kind==='release' && req.method==='POST' && routes.has(id)) {
        routes.get(id).gates[Number(url.searchParams.get('row'))]?.release();
        return new Response(null,{status:204});
    }
    if (kind==='ready') return new Response('ready');
    if (kind==='preflight-failure') {
        // Simulate a prerequisite check before constructing a streaming body.
        try { await Promise.reject(Error('Source unavailable')); }
        catch { return new Response('Source unavailable',{status:503,headers}); }
    }
    if (kind==='buffered') return htmlResponse(() => [header,...labels.map(row),footer],
        {progressive:false,signal:req.signal,status:202,headers});
    if (kind!=='report' || !id) return new Response('Not found',{status:404});
    const task = newTask(req, info);
    routes.set(id,task);
    if (req.method==='HEAD') return new Response(null,{status:202,headers});
    if (req.method!=='GET') return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
    return new Response(report(task,id==='disconnect-no-signal'?undefined:req.signal,id),{status:202,headers});
}

let port;
if (globalThis.Bun) {
    const server=Bun.serve({hostname:host,port:0,fetch:handler});
    port=server.port;
} else if (globalThis.Deno) {
    const server=Deno.serve({hostname:host,port:0,onListen(){}},handler);
    port=server.addr.port;
} else throw Error('Run with Bun or Deno');
console.log(JSON.stringify({origin:'http://'+host+':'+port,runtime:globalThis.Bun?.version??globalThis.Deno.version.deno}));
