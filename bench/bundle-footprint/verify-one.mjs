import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const [file,name]=process.argv.slice(2);
const app=(await import(pathToFileURL(resolve(file)))).default;
const query='<script> & "tea" 😀';
const queries=name==='dynamic'?['renderToString','sequenceResponse','not-an-export']:[query,'ordinary'];
const picked=response=>Object.fromEntries(['content-type','content-security-policy','x-warning-count'].map(key=>[key,response.headers.get(key)]));
const origin='http://localhost';
const chunks=[];
if(name==='ordered'){
    const response=app.fetch(new Request(origin+'/?q='+encodeURIComponent(query)));
    const reader=response.body.getReader(), decoder=new TextDecoder();
    for(let next;(next=await reader.read()).done!==true;)chunks.push(decoder.decode(next.value));
    assert.deepEqual(chunks,['<h1>Report</h1>','<p>&lt;script&gt; &amp; &quot;tea&quot; 😀</p>',
        '<p>Ready &amp; checked</p>','<footer>Done</footer>']);
}
const errors=[];
const server=createServer(async (req,res)=>{
    try{
        const response=await app.fetch(new Request(origin+req.url,{method:req.method,headers:req.headers}));
        res.writeHead(response.status,Object.fromEntries(response.headers));
        if(req.method==='HEAD'){if(response.body)await response.body.cancel();return res.end();}
        if(!response.body)return res.end();
        await pipeline(Readable.fromWeb(response.body),res);
    }catch(e){errors.push(String(e));res.destroy(e);}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const results=[];
try{
    for(const q of queries){
        const url='http://127.0.0.1:'+server.address().port+'/?q='+encodeURIComponent(q);
        for(const method of ['GET','HEAD']){
            const response=await fetch(url,{method});
            const body=await response.text();
            assert.equal(response.status,200);
            if(method==='HEAD')assert.equal(body,'');
            results.push({q,method,status:response.status,headers:picked(response),body});
        }
    }
    assert.deepEqual(errors,[]);
}finally{server.closeAllConnections?.();await new Promise(r=>server.close(r))}
console.log(JSON.stringify({results,chunks}));
