import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { use, unuse } from 'lume-ssr';
import { tenants, response, responseHeaders } from './view.js';

export const textFor = tenant => tenant.id + ' data <marker> &copy;';
export async function startServer({ unsafe = false } = {}) {
    const tasks = new Map();
    // An application-wide default, registered once, does not depend on a request.
    const removeDefaults = use({ name:'fixture-image-defaults', element(tag,props) {
        if(tag==='img') return {props:{loading:'lazy', ...props}};
    }});
    const server=createServer(async(req,res)=>{
        const url=new URL(req.url,'http://127.0.0.1');
        const [kind,mode,id,key]=url.pathname.slice(1).split('/');
        const finish=(status,body='',headers={})=>{res.writeHead(status,headers);res.end(req.method==='HEAD'?undefined:body);};
        if(kind==='assets' && Object.hasOwn(tenants,mode) && ['logo.svg','detail.svg'].includes(id)){
            return finish(200,'<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"><rect width="12" height="12" fill="blue"/></svg>',{'content-type':'image/svg+xml'});
        }
        if(kind==='state') return finish(200,JSON.stringify(tasks.get(mode)?.state??null),{'content-type':'application/json'});
        if(kind==='release'&&req.method==='POST'&&tasks.has(mode)){tasks.get(mode).release();return finish(204);}
        if(kind!=='page'||!['progressive','resolved','ordered','recover'].includes(mode)||!Object.hasOwn(tenants,id)||!key){
            return finish(404,'Not found');
        }
        if(!['GET','HEAD'].includes(req.method))return finish(405,'Method not allowed',{Allow:'GET, HEAD'});
        if(tasks.size>=128||tasks.has(key))return finish(503,'Fixture capacity');
        const nonce=randomBytes(18).toString('base64');
        if(req.method==='HEAD')return finish(200,'',responseHeaders(mode,nonce));
        const tenant=tenants[id], abort=new AbortController(), gate=Promise.withResolvers();
        const state={tenant:id,started:0,finished:0,aborted:0};
        tasks.set(key,{state,release:gate.resolve});
        res.on('close',()=>{if(!res.writableFinished)abort.abort(Error('client disconnected'));});
        // NEVER do this in production. This negative-control server has no real tenants/data.
        if(unsafe){
            unuse('fixture-request-prefix');
            use({name:'fixture-request-prefix',element(tag,props){
                if(tag==='img'&&typeof props.src==='string')return {props:{...props,src:tenant.assets+props.src.slice('/assets/'.length)}};
            }});
        }
        const load=async(context,signal)=>{
            state.started++;
            if(context!==tenant)throw Error('Expected the selected tenant');
            try{
                await new Promise((resolve,reject)=>{
                    const stop=()=>reject(signal.reason);
                    if(signal.aborted)return stop();
                    signal.addEventListener('abort',stop,{once:true});
                    gate.promise.then(resolve).finally(()=>signal.removeEventListener('abort',stop));
                });
                signal.throwIfAborted();
                if(mode==='recover')throw Error('Synthetic data failure');
                return textFor(context);
            }catch(error){if(signal.aborted)state.aborted++;throw error;}
            finally{state.finished++;}
        };
        try{
            const outgoing=response(tenant,mode,load,abort.signal,nonce,unsafe);
            res.writeHead(outgoing.status,Object.fromEntries(outgoing.headers));
            await pipeline(Readable.fromWeb(outgoing.body),res);
        }catch(error){res.destroy(error);}
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    return {origin:'http://127.0.0.1:'+server.address().port,async close(){
        for(const task of tasks.values())task.release();
        server.closeAllConnections();
        await new Promise(resolve=>server.close(resolve));
        unuse('fixture-request-prefix');removeDefaults();
    }};
}
