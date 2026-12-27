import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { h, raw, htmlResponse, sequenceResponse, Suspense } from 'lume-ssr';
import { validTree, badTree } from './view.js';

const mode=process.argv[2];
let healthy, rejectSibling, startCycle, returns=0, completion=0, recoveries=0;
function response(open,bad=false){
    if(mode==='root')return htmlResponse(open,{progressive:false});
    if(mode==='child')return htmlResponse(()=>h('main',null,open()),{progressive:false});
    if(mode==='ordered'){
        let read=false;
        return sequenceResponse(()=>({
            async next(){if(read)return {done:true};read=true;return {done:false,value:open()};},
            async return(){if(bad)returns++;return {done:true};}
        }),{before:()=>raw('<main>'),after:()=>{if(bad)completion++;return raw('</main>');}});
    }
    if(mode==='progressive')return htmlResponse(()=>h('main',null,h(Suspense,{
        fallback:h('p',null,'Waiting'),onError(error){if(bad)recoveries++;throw error;}
    },open())),{nonce:'fixture'});
    throw Error('Unknown mode');
}
async function broken(res){
    const late=new Promise((_,reject)=>{rejectSibling=reject;});
    try{
        const gate=mode==='progressive'?new Promise(resolve=>{startCycle=resolve;}):undefined;
        const rendered=response(()=>badTree(late,gate),true);
        if(mode==='progressive'){
            const reader=rendered.body.getReader();
            try{
                const shell=await reader.read();
                res.writeHead(200,{'content-type':'text/html; charset=utf-8'});
                res.write(shell.value);
                for(;;){const part=await reader.read();if(part.done)break;res.write(part.value);}
                assert.fail('cyclic render completed');
            }finally{reader.releaseLock();}
        }else{
            await rendered.text();
            assert.fail('cyclic render completed');
        }
    }catch(error){
        if(res.headersSent)res.destroy(error);
        else res.writeHead(500,{'content-type':'text/plain; charset=utf-8'}).end('Unable to render');
        await new Promise(resolve=>setImmediate(resolve));
        process.send({type:'failed',name:error.name,message:error.message,returns,completion,recoveries});
    }
}
const server=createServer(async(req,res)=>{
    if(req.url==='/valid'){
        const body=await response(validTree).text();
        res.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end(body);return;
    }
    if(req.url==='/healthy'){
        res.writeHead(200,{'content-type':'text/html; charset=utf-8'});
        res.write('<main>Independent request: ');healthy=res;return;
    }
    if(req.url==='/cycle'){
        // The parent receives the start signal before the potentially
        // nonterminating renderer; it controls the external safety deadline.
        process.send({type:'started'},()=>{void broken(res);});return;
    }
    res.writeHead(404).end();
});
process.on('message',async message=>{
    if(message==='start-cycle'){
        assert.ok(startCycle);
        queueMicrotask(()=>{process.send({type:'cycle-started'});startCycle();});
    }
    if(message==='release'){assert.ok(healthy);healthy.end('complete</main>');}
    if(message==='reject-late'){
        assert.ok(rejectSibling);rejectSibling(Error('late sibling rejection'));
        await new Promise(resolve=>setImmediate(resolve));
        process.send({type:'observed'});
    }
    if(message==='close'){
        server.closeAllConnections();server.close(()=>process.disconnect());
    }
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
process.send({type:'ready',origin:'http://127.0.0.1:'+server.address().port});
