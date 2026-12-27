import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { h, raw, renderToString, renderDocument, sequenceResponse } from 'lume-ssr';
import { Header, Row, Summary, rows, note, open, table, close } from './view.js';

function gate() {
    let release;
    const promise = new Promise(resolve => { release = resolve; });
    return { promise, release };
}
function fixture(hold, options={}) {
    return { hold, ...options, first:gate(), rest:gate(), summary:gate(),
        stats:{opened:0,requested:0,yielded:0,returned:0,released:0,rowPending:0,rowPeak:0,
            summaryStarted:0,summaryFinished:0,summaryAborted:0,mainClosed:0} };
}
async function wait(state,key,signal) {
    if(!state.hold)return delay(key==='summary'?1200:250,undefined,{signal});
    signal.throwIfAborted();
    let abort;
    try {
        await Promise.race([state[key].promise,new Promise((_,reject)=>{
            abort=()=>reject(signal.reason);signal.addEventListener('abort',abort,{once:true});
        })]);
        signal.throwIfAborted();
    }finally{signal.removeEventListener('abort',abort);}
}
export function openRows(state,signal) {
    const stats=state.stats;
    stats.opened++;
    let index=0,released=false;
    const release=()=>{if(!released){released=true;stats.released++;}};
    return {
        async next(){
            if(released)return {done:true};
            if(index===rows.length){release();return {done:true};}
            stats.requested++;stats.rowPending++;stats.rowPeak=Math.max(stats.rowPeak,stats.rowPending);
            try{
                if(index===0)await wait(state,'first',signal);
                if(index===1)await wait(state,'rest',signal);
                signal.throwIfAborted();
                if(state.failRow&&index===1)throw Error('Row unavailable');
                stats.yielded++;return {done:false,value:rows[index++]};
            }finally{stats.rowPending--;}
        },
        async return(){stats.returned++;release();return {done:true};}
    };
}
function mainResponse(state,url,signal,headers) {
    return sequenceResponse(work=>openRows(state,work),{
        before:async()=>raw(open+await renderToString(h(Header,{url}))+table),
        render:Row,after:()=>raw(close),signal,headers
    });
}

// Independent native HTML oracle. Fixed markup and escaped text, not a benchmark.
const esc=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const nativeHeader=url=>'<h1>Stock report</h1><p>Rows arrive in order. Wait for the report completion note.</p><aside><h2>Supplier note (optional)</h2><p><a href="'+esc(url)+'">Open supplier note separately</a></p><iframe title="Supplier note" src="'+esc(url)+'" sandbox="" width="280" height="132" referrerpolicy="no-referrer" loading="eager"></iframe></aside>';
const nativeRow=row=>'<tr data-row="'+row.id+'"><th scope="row">'+row.id+'</th><td>'+esc(row.name)+'</td><td>'+row.available+'</td></tr>';
async function* nativeReport(state,url,signal){
    yield open+nativeHeader(url)+table;
    const cursor=openRows(state,signal);
    let complete=false;
    try{
        for(;;){
            const row=await cursor.next();
            if(row.done){complete=true;break;}
            yield nativeRow(row.value);
        }
        yield close;
    }finally{if(!complete)await cursor.return();}
}
const summaryDocument=failed=>renderDocument({head:h('title',null,'Supplier note'),body:h(Summary,{failed})});
const nativeSummary=failed=>'<!doctype html>'+'<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Supplier note</title></head><body><main><h1>Supplier note</h1><p id="note">'+esc(failed?'Note unavailable. Try again separately.':note)+'</p></main></body></html>';
export async function startServer({hold=false}={}){
    const states=new Map();
    function prepare(id,options={}){
        if(!/^[a-z0-9-]+$/.test(id)||states.has(id))throw Error('Use a new fixture id');
        if(states.size>=100)throw Error('Fixture full');
        const state=fixture(hold,options);states.set(id,state);return state;
    }
    const server=createServer(async(req,res)=>{
        const match=/^\/(lume|native)\/(report|summary)\/([a-z0-9-]+)$/.exec(req.url??'');
        if(!match)return res.writeHead(404).end();
        const [,kind,route,id]=match;
        let state=states.get(id);
        if(!state&&hold)return res.writeHead(404).end();
        if(!state&&states.size>=100)return res.writeHead(503).end('Fixture full');
        const csp="default-src 'none'; base-uri 'none'; form-action 'none'; script-src 'none'; frame-src "+
            (route==='report'&&!state?.blocked?"'self'":"'none'")+"; frame-ancestors "+(route==='summary'?"'self'":"'none'");
        const headers={'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':csp};
        if(req.method==='HEAD')return res.writeHead(route==='summary'&&state?.failSummary?503:200,headers).end();
        if(req.method!=='GET')return res.writeHead(405,{...headers,allow:'GET, HEAD'}).end();
        state??=prepare(id);
        const controller=new AbortController();
        res.on('close',()=>{
            if(route==='report')state.stats.mainClosed++;
            if(!res.writableFinished)controller.abort();
        });
        try{
            if(route==='summary'){
                state.stats.summaryStarted++;
                try{
                    await wait(state,'summary',controller.signal);
                    const body=kind==='lume'?await summaryDocument(state.failSummary):nativeSummary(state.failSummary);
                    res.writeHead(state.failSummary?503:200,headers).end(body);state.stats.summaryFinished++;
                }catch(error){if(controller.signal.aborted)state.stats.summaryAborted++;else throw error;}
            }else{
                const url='/'+kind+'/summary/'+id;
                const body=kind==='lume'?Readable.fromWeb(mainResponse(state,url,controller.signal,headers).body):
                    Readable.from(nativeReport(state,url,controller.signal),{objectMode:false,highWaterMark:1});
                res.writeHead(200,headers);await pipeline(body,res);
            }
        }catch(error){if(res.headersSent)res.destroy(error);else res.writeHead(500,headers).end('Unable to render');}
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    return {origin:'http://127.0.0.1:'+server.address().port,prepare:(id,options)=>{prepare(id,options);},
        stats:id=>({...states.get(id).stats}),release:(id,key)=>states.get(id)[key].release(),
        close:()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);})};
}
export function demandFixture(){
    const state=fixture(true);
    return { response:mainResponse(state,'/lume/summary/demand',undefined,{}), stats:state.stats,
        release:key=>state[key].release() };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const app=await startServer();console.log(app.origin+'/lume/report/demo');
}
