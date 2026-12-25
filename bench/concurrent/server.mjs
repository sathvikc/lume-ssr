import { createServer } from 'node:http';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { renderSequence, raw } from 'lume-ssr';
import { orderedReport, shell, tail, Row } from './node_modules/lume-ssr/examples/ordered-report/report.mjs';
import { count,item } from './fixture.mjs';

const [mode]=process.argv.slice(2);
const runs=new Map(), pending=new Map();
let active=0, peakActive=0, live=0, peakLive=0, baseline, startedAt, startedCPU;
let peaks={rss:0,heapUsed:0,readable:0,writable:0};
const measure=()=>{
    const memory=process.memoryUsage();
    peaks.rss=Math.max(peaks.rss,memory.rss);
    peaks.heapUsed=Math.max(peaks.heapUsed,memory.heapUsed);
    const totals=[...pending.values()].reduce((s,p)=>[s[0]+p.reader.readableLength,s[1]+p.res.writableLength],[0,0]);
    peaks.readable=Math.max(peaks.readable,totals[0]);
    peaks.writable=Math.max(peaks.writable,totals[1]);
};
const sampler=setInterval(()=>{if(startedAt)measure();},10).unref();
const headers={'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; script-src 'none'; base-uri 'none'",'cache-control':'no-store'};
function openRows(id,limit,stats,signal) {
    stats.opened++;live++;peakLive=Math.max(peakLive,live);
    return (async function*(){
        try {
            for(let i=1;i<=limit;i++){
                stats.requested++;
                if(i===1||i%64===0) await wait(2,undefined,{signal});
                signal.throwIfAborted();
                stats.yielded++;
                yield item(id,i);
            }
        } finally {
            live--;stats.released++;if(signal.aborted)stats.aborted++;
        }
    })();
}
function statsSnapshot(){
    return {active,peakActive,live,peakLive,requests:[...runs.entries()].map(([id,stats])=>({id,...stats})),peaks};
}
const server=createServer({highWaterMark:16384},async(req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    if(url.pathname==='/state'){
        res.setHeader('content-type','application/json');res.end(JSON.stringify(statsSnapshot()));return;
    }
    if(url.pathname==='/begin'){
        if(startedAt||active!==0){res.writeHead(400);res.end();return;}
        runs.clear();peakActive=peakLive=0;global.gc();
        baseline=process.memoryUsage();startedCPU=process.cpuUsage();startedAt=performance.now();
        measure();res.end('ok');return;
    }
    if(url.pathname==='/end'){
        if(active!==0||live!==0){res.writeHead(409);res.end();return;}
        measure();const elapsedMs=performance.now()-startedAt,cpu=process.cpuUsage(startedCPU);
        startedAt=null;
        global.gc();global.gc();
        res.setHeader('content-type','application/json');
        res.end(JSON.stringify({...statsSnapshot(),elapsedMs,cpu,baseline,postGC:process.memoryUsage(),maxRSSKiB:process.resourceUsage().maxRSS}));
        return;
    }
    const id=url.searchParams.get('id');
    if(url.pathname!=='/report'||!id||!/^([fsd][0-9]|warm[12])$/.test(id)||runs.has(id)||active>=8){
        res.writeHead(400);res.end();return;
    }
    const stats={opened:0,requested:0,yielded:0,released:0,aborted:0,completed:false,disconnected:false};
    runs.set(id,stats);active++;peakActive=Math.max(peakActive,active);
    const limit=id.startsWith('warm')?128:count;
    const work=new AbortController();
    const close=()=>{
        if(!res.writableFinished){stats.disconnected=true;work.abort(new Error('HTTP response disconnected'));}
    };
    res.once('close',close);
    try {
        const source=signal=>openRows(id,limit,stats,signal);
        const stream=mode==='manual'?orderedReport(source,{signal:work.signal}):renderSequence(async function*(signal){
            yield raw(shell);
            for await (const row of source(signal)) yield Row(row);
            yield raw(tail);
        },{signal:work.signal});
        const reader=Readable.fromWeb(stream,{highWaterMark:16384});
        pending.set(id,{reader,res});
        res.writeHead(200,headers);
        await pipeline(reader,res);
        stats.completed=true;
    } catch(error) {
        if(!res.destroyed)res.destroy();
        if(!stats.disconnected){stats.failure=String(error);}
    } finally {
        pending.delete(id);active--;res.off('close',close);
    }
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
console.log(JSON.stringify({origin:'http://127.0.0.1:'+server.address().port}));
