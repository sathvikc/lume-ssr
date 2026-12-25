import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { renderToString } from 'lume-ssr';
import { Page } from './build/view.js';

export const BODY_LIMIT = 8192, FILE_LIMIT = 1024;
class HttpError extends Error {
    constructor(status,message){super(message);this.status=status;}
}
const headers=enhanced=>({
    'content-type':'text/html; charset=utf-8',
    'cache-control':'no-store',
    'x-content-type-options':'nosniff',
    'content-security-policy':"default-src 'none'; script-src "+(enhanced?"'self'; connect-src 'self'":"'none'")+"; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
});

// The demo accepts only one boundary parameter, using RFC 2046 bchars
// (1–70 characters, no trailing space); other media types are unsupported.
function multipartType(req) {
    const type=req.headers['content-type']??'';
    if(type.split(';')[0].trim().toLowerCase()!=='multipart/form-data')
        throw new HttpError(415,'Expected multipart/form-data.');
    const match=/^multipart\/form-data[ \t]*;[ \t]*boundary[ \t]*=[ \t]*(?:"([0-9A-Za-z'()+_,.\/:=? -]{1,70})"|([0-9A-Za-z'+_.-]{1,70}))[ \t]*$/i.exec(type);
    const boundary=match?.[1]??match?.[2];
    if(!boundary||boundary.endsWith(' '))throw new HttpError(400,'Invalid multipart boundary.');
    if(req.headers['content-encoding'] && req.headers['content-encoding'].toLowerCase()!=='identity')
        throw new HttpError(415,'Encoded request bodies are not supported.');
    return type;
}

// Read at most the raw entity limit before starting the native body parser.
// Pause rather than destroy the socket immediately on overflow, letting the
// caller send 413 with Connection: close. The counters track held payload bytes,
// not total socket buffers, allocations or RSS.
function readBounded(req,signal,stats) {
    if(req.headers['content-length']!==undefined && Number(req.headers['content-length'])>BODY_LIMIT)
        return Promise.reject(new HttpError(413,'Request is too large.'));
    return new Promise((resolve,reject)=>{
        const chunks=[];
        let size=0, done=false;
        stats.readers++;
        const cleanup=()=>{
            req.off('data',data);req.off('end',end);req.off('error',fail);
            signal.removeEventListener('abort',abort);
            stats.readers--;
        };
        function fail(error){
            if(done)return;done=true;req.pause();cleanup();
            stats.heldBytes-=size;chunks.length=0;reject(error);
        }
        function abort(){fail(signal.reason);}
        function data(chunk){
            if(size+chunk.length>BODY_LIMIT){fail(new HttpError(413,'Request is too large.'));return;}
            chunks.push(chunk);size+=chunk.length;stats.heldBytes+=chunk.length;
            stats.maxHeldBytes=Math.max(stats.maxHeldBytes,stats.heldBytes);
        }
        function end(){
            if(done)return;done=true;cleanup();
            const body=Buffer.concat(chunks,size);chunks.length=0;resolve(body);
        }
        if(signal.aborted){abort();return;}
        signal.addEventListener('abort',abort,{once:true});
        req.on('data',data);req.once('end',end);req.once('error',fail);
    });
}
function singleton(fields,name){
    const values=fields.getAll(name);
    if(values.length!==1)throw new HttpError(400,'Unexpected or repeated form field.');
    return values[0];
}
function readFields(fields) {
    const allowed=new Set(['attachment','note','tag','intent']);
    if([...fields.keys()].some(key=>!allowed.has(key)))throw new HttpError(400,'Unexpected form field.');
    const file=singleton(fields,'attachment'),note=singleton(fields,'note'),intent=singleton(fields,'intent');
    const tags=fields.getAll('tag');
    if(typeof note!=='string'||note.length>120||intent!=='preview'||
        tags.some(tag=>typeof tag!=='string'||!['review','sample'].includes(tag))||new Set(tags).size!==tags.length)
        throw new HttpError(400,'Invalid form fields.');
    return {file,note,tags,intent};
}
async function validateFile({file,note,tags,intent}) {
    if(typeof file==='string'||!file.name||!file.size)throw new HttpError(422,'Choose a nonempty text file.');
    if(file.size>FILE_LIMIT)throw new HttpError(422,'File must be at most 1 KiB.');
    if(file.type!=='text/plain'||file.name.length>160)throw new HttpError(422,'Choose a short-named text/plain file.');
    let text;
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());}
    catch{throw new HttpError(422,'File must contain valid UTF-8 text.');}
    if(text.includes('\0'))throw new HttpError(422,'File must contain text, not binary data.');
    // The filename and advertised media type are untrusted metadata. Never
    // use them as a path, authority or permission to execute file content.
    return {name:file.name,bytes:file.size,mime:file.type,text,note,tags,intent};
}

export async function startServer() {
    const script=await readFile(new URL('enhance.js',import.meta.url));
    const stats={active:0,readers:0,heldBytes:0,maxHeldBytes:0,parseStarts:0,parseSuccess:0,oversized:0,aborted:0};
    const server=createServer({rejectNonStandardBodyWrites:true,requestTimeout:10000,headersTimeout:10000,maxHeaderSize:8192},async(req,res)=>{
        let body, draft, responding=false;
        const work=new AbortController();
        stats.active++;
        // IncomingMessage may emit an error after an early response; keep it
        // observed even when the bounded reader has removed its listeners.
        req.on('error',()=>{});
        const disconnect=()=>{if(!work.signal.aborted){stats.aborted++;work.abort(new Error('Client disconnected'));}};
        req.once('close',()=>{if(!req.complete&&!responding)disconnect();});
        res.once('close',()=>{if(!res.writableFinished)disconnect();});
        const timeout=setTimeout(()=>work.abort(new HttpError(408,'Request timed out.')),5000);
        const send=async(status,props={},extra={})=>{
            if(res.destroyed)return;
            const enhanced=Boolean(props.enhanced);
            const html=req.method==='HEAD'?undefined:await renderToString(Page,{...props,status});
            if(res.destroyed)return;responding=true;
            res.writeHead(status,{...headers(enhanced),...extra});
            res.end(html);
        };
        try{
            const path=new URL(req.url,'http://127.0.0.1').pathname;
            if(path==='/enhance.js'&&(req.method==='GET'||req.method==='HEAD')){
                responding=true;res.writeHead(200,{'content-type':'text/javascript; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
                res.end(req.method==='HEAD'?undefined:script);return;
            }
            if(!['/','/enhanced','/preview'].includes(path))return await send(404,{error:'Not found.'},{connection:'close'});
            if(req.method==='GET'||req.method==='HEAD')return await send(200,{enhanced:path==='/enhanced'});
            if(req.method!=='POST'||path!=='/preview')
                return await send(405,{error:'Method not allowed.'},{allow:path==='/preview'?'GET, HEAD, POST':'GET, HEAD',connection:'close'});
            const type=multipartType(req);
            body=await readBounded(req,work.signal,stats);
            work.signal.throwIfAborted();
            stats.parseStarts++;
            let fields;
            try{fields=await new Request('http://127.0.0.1/preview',{method:'POST',headers:{'content-type':type},body}).formData();}
            catch{throw new HttpError(400,'Malformed multipart body.');}
            stats.parseSuccess++;
            work.signal.throwIfAborted();
            const values=readFields(fields);
            draft={note:values.note,tags:values.tags};
            const receipt=await validateFile(values);
            work.signal.throwIfAborted();
            await send(200,{receipt});
        }catch(error){
            if(error instanceof HttpError){
                if(error.status===413)stats.oversized++;
                if(!res.headersSent&&!res.destroyed)await send(error.status,{error:error.message,draft:error.status===422?draft:undefined},{connection:'close'});
            }else if(!work.signal.aborted&&!res.headersSent&&!res.destroyed){
                await send(500,{error:'Preview failed.'},{connection:'close'});
            }
        }finally{
            clearTimeout(timeout);if(body)stats.heldBytes-=body.length;
            body=undefined;stats.active--;
        }
    });
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    return {origin:'http://127.0.0.1:'+server.address().port,stats,
        close:async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
    const {origin}=await startServer();console.log(origin);
}
