import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { response, literal } from './view.js';

function deferred(){
    let resolve,reject;
    const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
    // A retired or closed fixture gate may never be consumed.
    promise.catch(()=>{});
    return {promise,resolve,reject};
}
function policy(nonce,scripts){
    return "default-src 'none'; base-uri 'none'; object-src 'none'; "+
        "script-src "+(scripts?"'nonce-"+nonce+"' 'strict-dynamic'":"'none'")+"; "+
        "style-src 'none'; style-src-attr 'unsafe-inline'; "+
        "require-trusted-types-for 'script'; trusted-types 'none'";
}
export async function startServer(){
    const tasks=new Map();
    let serial=0;
    const server=createServer(async(req,res)=>{
        const task=tasks.get(req.url);
        if(!task){res.writeHead(404).end();return;}
        if(req.method!=='GET'){res.writeHead(405,{Allow:'GET'}).end();return;}
        const {mode,nonce,headerNonce,gates}=task;
        const csp=policy(headerNonce,!['resolved','ordered'].includes(mode));
        const headers={'content-security-policy':csp,'cache-control':'no-store','content-type':'text/html; charset=utf-8'};
        try{
            if(mode==='negative'){
                // Only this isolated nonce-authorized test page exercises a
                // string sink and an attempted disallowed policy creation.
                const body='<!doctype html><html lang="en"><meta charset="utf-8"><title>TT control</title>'+
                    '<p id="sink">unchanged</p><script nonce="'+nonce+'">'+
                    'window.__negative={supported:!!(window.trustedTypes&&trustedTypes.createPolicy),sink:"not tested",policy:"not tested"};'+
                    'try{document.getElementById("sink").innerHTML="<b>ordinary string</b>";window.__negative.sink="accepted";}'+
                    'catch(e){window.__negative.sink=e.name;}'+
                    'if(window.__negative.supported&&window.__negative.sink==="TypeError"){'+
                    'try{trustedTypes.createPolicy("fixture-denied",{createHTML:s=>s});window.__negative.policy="accepted";}'+
                    'catch(e){window.__negative.policy=e.name;}}'+
                    '</script></html>';
                task.chunks.push(Buffer.from(body));res.writeHead(200,headers);res.end(body);
            }else{
                const outgoing=response(Object.fromEntries(Object.entries(gates).map(([name,gate])=>[name,gate.promise])),
                    mode==='wrong-nonce'?'progressive':mode,nonce,headers);
                task.started.resolve();
                res.writeHead(outgoing.status,Object.fromEntries(outgoing.headers));
                await pipeline(Readable.fromWeb(outgoing.body),new Transform({
                    transform(chunk,encoding,done){task.chunks.push(Buffer.from(chunk));done(null,chunk);}
                }),res);
            }
        }catch(error){task.errors.push(error.message);res.destroy(error);}
        finally{task.finished.resolve();}
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    return {
        origin,
        prepare(mode){
            const path='/scenario-'+(++serial),nonce=randomBytes(18).toString('base64');
            const gates=Object.fromEntries(['parent','child','sibling'].map(name=>[name,deferred()]));
            const task={mode,nonce,headerNonce:mode==='wrong-nonce'?randomBytes(18).toString('base64'):nonce,
                gates,started:deferred(),finished:deferred(),chunks:[],errors:[]};
            tasks.set(path,task);
            return {...task,url:origin+path,html:()=>Buffer.concat(task.chunks).toString('utf8'),
                release(name,value=literal){gates[name].resolve(value);},
                reject(name){gates[name].reject(Error('Synthetic data failure'));}};
        },
        async close(){
            for(const task of tasks.values())for(const gate of Object.values(task.gates))gate.resolve(literal);
            server.closeAllConnections();
            await new Promise(resolve=>server.close(resolve));
        }
    };
}
