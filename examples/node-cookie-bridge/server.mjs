import { createServer } from 'node:http';
import { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { response } from './view.js';

// Fictional preferences only; no real session, credentials or user data.
export const cookies = [
    'theme=blue; Expires=Tue, 01 Jan 2030 00:00:00 GMT; Path=/; SameSite=Lax',
    'locale=fr; Path=/; HttpOnly; SameSite=Lax',
    'detail=compact; Path=/details; SameSite=Lax'
];
const headers = [
    ['content-type','text/html; charset=utf-8'], ['cache-control','private, no-store'],
    ['content-security-policy',"default-src 'none'; script-src 'none'"],
    ...cookies.map(value=>['set-cookie',value])
];
const kinds=['native','html','ordered'];
const bridges=['flat','owned','modern'];
const hasGetSetCookie=typeof Headers.prototype.getSetCookie==='function';

// Inspect actual native and renderer response metadata before involving Node HTTP.
const direct={};
for(const kind of kinds){
    const r=await response(kind,headers,false,new AbortController().signal,()=>{});
    direct[kind]={
        fields:[...r.headers].filter(([name])=>name==='set-cookie').map(([,value])=>value),
        combined:r.headers.get('set-cookie'),
        separate:hasGetSetCookie?r.headers.getSetCookie():null,
        body:await r.text()
    };
}
// Separate host adapter control: the HTTP fixture below intentionally
// buffers these tiny bodies so a transport bug cannot obscure cookie metadata.
const adapterControl={};
for(const kind of kinds){
    const outgoing=await response(kind,headers,false,new AbortController().signal,()=>{});
    const chunks=[];
    try{
        await pipeline(Readable.fromWeb(outgoing.body),new Writable({
            write(chunk,encoding,done){chunks.push(chunk);done();}
        }));
        adapterControl[kind]={body:Buffer.concat(chunks).toString('utf8')};
    }catch(error){
        adapterControl[kind]={error:error.code??error.name,bytes:Buffer.concat(chunks).length};
    }
}
const starts={native:0,html:0,ordered:0};
function bridgeHeaders(outgoing,method){
    if(method==='flat')return Object.fromEntries(outgoing.headers); // Deliberately wrong negative control.
    // Transfer ordinary fields without the special Set-Cookie field.
    const result=Object.fromEntries([...outgoing.headers].filter(([name])=>name!=='set-cookie'));
    result['set-cookie']=method==='modern'?outgoing.headers.getSetCookie():cookies;
    return result;
}
function cookiePairs(value=''){
    // Fixture echo for known public preference names only. Not a cookie parser for authentication.
    return value.split(';').map(part=>part.trim()).filter(part=>['theme=blue','locale=fr','detail=compact'].includes(part)).sort();
}
const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    const finish=(status,body='',meta={})=>{res.writeHead(status,meta);res.end(req.method==='HEAD'?undefined:body);};
    if(url.pathname==='/state')return finish(200,JSON.stringify(starts),{'content-type':'application/json','cache-control':'private, no-store'});
    if(url.pathname==='/echo'||url.pathname==='/details/echo')return finish(200,JSON.stringify(cookiePairs(req.headers.cookie)),{'content-type':'application/json','cache-control':'private, no-store'});
    const [route,kind,bridge]=url.pathname.slice(1).split('/');
    if(route!=='set'||!kinds.includes(kind)||!bridges.includes(bridge))return finish(404,'Not found');
    if(!['GET','HEAD'].includes(req.method))return finish(405,'Method not allowed',{Allow:'GET, HEAD'});
    if(bridge==='modern'&&!hasGetSetCookie)return finish(501,'getSetCookie unavailable; use the original cookie array');
    const abort=new AbortController();
    res.on('close',()=>{if(!res.writableFinished)abort.abort(Error('client disconnected'));});
    try{
        const outgoing=await response(kind,headers,req.method==='HEAD',abort.signal,()=>starts[kind]++);
        // These tiny fixture bodies are buffered to isolate header transfer,
        // not to demonstrate a streaming transport adapter.
        const body=outgoing.body?Buffer.from(await outgoing.arrayBuffer()):undefined;
        res.writeHead(outgoing.status,bridgeHeaders(outgoing,bridge));
        res.end(body);
    }catch(error){
        console.error(error);
        if(!res.headersSent)finish(500,'Rendering failed');
        else res.destroy(error);
    }
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
console.log(JSON.stringify({origin:'http://127.0.0.1:'+server.address().port,node:process.version,hasGetSetCookie,direct,adapterControl}));
