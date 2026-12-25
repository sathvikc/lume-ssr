import assert from 'node:assert/strict';
import { request } from 'node:http';
import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';
import { BODY_LIMIT,FILE_LIMIT,startServer } from './server.mjs';

const chrome=process.argv[2];
if(!chrome)throw Error('Pass absolute Chrome executable path');
const {origin,stats,close}=await startServer();
const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
const filename='sample <img>.txt';
const text='\n</pre><img src=x onerror=alert(1)> &copy; café\r\nend';
const bytes=Buffer.from(text);
const note='<script>alert(1)</script> & café';
const evidence={cases:[]};
const digest=b=>createHash('sha256').update(b).digest('hex');
const total=()=>({active:stats.active,readers:stats.readers,heldBytes:stats.heldBytes,parseStarts:stats.parseStarts,parseSuccess:stats.parseSuccess,aborted:stats.aborted,oversized:stats.oversized});
async function eventually(condition,label) {
    for(let i=0;i<200;i++){if(condition())return;await sleep(10);}
    throw Error('Timed out: '+label);
}
const idle=()=>eventually(()=>stats.active===0&&stats.readers===0&&stats.heldBytes===0,'request cleanup');
function wire(path,method,headers,body=Buffer.alloc(0)){
    return new Promise((resolve,reject)=>{
        const req=request(origin+path,{method,headers},res=>{
            const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('error',reject);
            res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks),complete:res.complete}));
        });
        req.on('error',reject);req.setTimeout(6000,()=>req.destroy(Error('HTTP timeout')));req.end(body);
    });
}
const boundary='fixture-123';
const field=(name,value)=>({name,value});
const file=(name,value,type='text/plain')=>({name:'attachment',filename:name,value,type});
const normal=[file(filename,bytes),field('note',note),field('tag','review'),field('tag','sample'),field('intent','preview')];
function multipart(parts,b=boundary) {
    const chunks=[];
    for(const part of parts){
        chunks.push(Buffer.from('--'+b+'\r\nContent-Disposition: form-data; name="'+part.name+'"'+
            (part.filename!==undefined?'; filename="'+part.filename+'"\r\nContent-Type: '+part.type:'')+'\r\n\r\n'));
        chunks.push(Buffer.from(part.value),Buffer.from('\r\n'));
    }
    chunks.push(Buffer.from('--'+b+'--\r\n'));return Buffer.concat(chunks);
}
const type='multipart/form-data; boundary='+boundary;
async function check(name,status,body,contentType=type,extra={},path='/preview',method='POST',shouldParse) {
    const before=stats.parseStarts;
    const response=await wire(path,method,{'content-type':contentType,'content-length':String(body.length),...extra},body);
    assert.equal(response.status,status,name);assert(response.complete,name);
    assert.equal(response.headers['cache-control'],'no-store');
    if(method==='HEAD')assert.equal(response.body.length,0);
    if(status!==200&&method!=='HEAD')assert.match(response.body.toString(),/Could not preview/);
    await idle();
    if(shouldParse!==undefined)assert.equal(stats.parseStarts-before,shouldParse?1:0,name+' parser starts');
    evidence.cases.push({name,status,parseStarts:stats.parseStarts-before});
    return response;
}
async function browserPost(js) {
    const context=await browser.newContext({javaScriptEnabled:js});
    await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    try {
        const page=await context.newPage(), start=js?'/enhanced':'/';
        const initial=await page.goto(origin+start);
        assert.equal(initial.status(),200);
        assert.match(initial.headers()['content-security-policy'],js?/script-src 'self'/:/script-src 'none'/);
        assert.equal(await page.locator('form').getAttribute('enctype'),'multipart/form-data');
        await page.locator('#attachment').setInputFiles({name:filename,mimeType:'text/plain',buffer:bytes});
        await page.getByLabel('Note').fill(note);
        await page.getByLabel('Review').check();await page.getByLabel('Sample').check();
        const [response]=await Promise.all([
            page.waitForResponse(r=>r.url()===origin+'/preview'&&r.request().method()==='POST'),
            page.getByRole('button',{name:'Preview'}).click()
        ]);
        assert.equal(response.status(),200);
        assert.match(response.request().headers()['content-type'],/^multipart\/form-data; boundary=/);
        assert.equal(response.headers()['cache-control'],'no-store');
        await page.getByRole('heading',{name:'Preview received'}).waitFor();
        const receipt=await page.locator('#result').evaluate(el=>el.outerHTML);
        assert.equal(await page.locator('#filename').textContent(),filename);
        assert.equal(await page.locator('#size').textContent(),String(bytes.length));
        assert.equal(await page.locator('#mime').textContent(),'text/plain');
        assert.equal(await page.locator('#submitted-note').textContent(),note);
        assert.equal(await page.locator('#tags').textContent(),'review, sample');
        assert.equal(await page.locator('#intent').textContent(),'preview');
        assert.equal(await page.locator('#text').textContent(),text.replace(/\r\n/g,'\n'));
        assert.equal(await page.locator('#result img,#result script').count(),0);
        assert.equal(page.url(),origin+(js?'/enhanced':'/preview'));
        const fileCount=await page.locator('#attachment').evaluate(input=>input.files.length);
        assert.equal(fileCount,js?1:0);
        const html=await response.body();
        // Check the same 422 response through both browser paths.
        await page.locator('#attachment').setInputFiles({name:'large.txt',mimeType:'text/plain',buffer:Buffer.alloc(FILE_LIMIT+1,65)});
        await page.getByLabel('Note').fill(note);
        await page.getByLabel('Review').check();await page.getByLabel('Sample').check();
        const [invalid]=await Promise.all([
            page.waitForResponse(r=>r.url()===origin+'/preview'&&r.request().method()==='POST'),
            page.getByRole('button',{name:'Preview'}).click()
        ]);
        assert.equal(invalid.status(),422);
        await page.locator('#result[data-status="422"]').waitFor();
        assert.equal(await page.locator('#attachment').evaluate(input=>input.files[0]?.name??null),js?'large.txt':null);
        assert.equal(await page.getByLabel('Note').inputValue(),note);
        assert.equal(await page.getByLabel('Review').isChecked(),true);
        assert.equal(await page.getByLabel('Sample').isChecked(),true);
        assert.equal(page.url(),origin+(js?'/enhanced':'/preview'));
        const invalidHTML=await invalid.body();
        return {receipt,html,invalidHTML,selectionRetained:fileCount===1};
    }finally{await context.close();}
}
async function chunkedOverflow() {
    const before=stats.parseStarts;
    let req;
    const response=new Promise((resolve,reject)=>{
        req=request(origin+'/preview',{method:'POST',headers:{'content-type':type,'transfer-encoding':'chunked'}},res=>{
            const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('error',reject);
            res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks),complete:res.complete}));
        });
        req.on('error',reject);req.setTimeout(6000,()=>req.destroy(Error('HTTP timeout')));
    });
    req.write(Buffer.alloc(1024,65));
    await eventually(()=>stats.heldBytes===1024,'first chunk received');
    req.end(Buffer.alloc(BODY_LIMIT,66));
    const result=await response;
    assert.equal(result.status,413);assert(result.complete);assert.equal(result.headers.connection,'close');assert.equal(result.headers['cache-control'],'no-store');
    await idle();assert.equal(stats.parseStarts,before);
    evidence.cases.push({name:'chunked overflow after initial read',status:413,parseStarts:0});
}
async function timeout() {
    const before=stats.parseStarts;
    let req;
    const result=new Promise((resolve,reject)=>{
        req=request(origin+'/preview',{method:'POST',headers:{'content-type':type,'transfer-encoding':'chunked'}},res=>{
            const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('error',reject);
            res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks),complete:res.complete}));
        });
        req.on('error',reject);req.setTimeout(7000,()=>req.destroy(Error('HTTP timeout')));
    });
    req.write(Buffer.from('--'+boundary+'\r\n'));
    await eventually(()=>stats.readers===1&&stats.heldBytes>0,'timed read starts');
    const response=await result;
    assert.equal(response.status,408);assert(response.complete);assert.equal(response.headers.connection,'close');
    assert.equal(response.headers['cache-control'],'no-store');
    await idle();assert.equal(stats.parseStarts,before);
    evidence.cases.push({name:'partial body timeout',status:408,parseStarts:0});
}
async function disconnect() {
    const before=total();
    const req=request(origin+'/preview',{method:'POST',headers:{'content-type':type,'transfer-encoding':'chunked'}});
    req.on('error',()=>{});
    req.write(Buffer.from('--'+boundary+'\r\nContent-Disposition: form-data; name="note"\r\n\r\npartial'));
    await eventually(()=>stats.readers===1&&stats.heldBytes>0,'partial body received');
    req.destroy();
    await idle();
    assert.equal(stats.aborted,before.aborted+1);assert.equal(stats.parseStarts,before.parseStarts);
    evidence.disconnect={parserNotStarted:true,active:stats.active,readers:stats.readers,heldBytes:stats.heldBytes};
}
try{
    const native=await browserPost(false),enhanced=await browserPost(true);
    assert.equal(native.receipt,enhanced.receipt);assert.deepEqual(native.html,enhanced.html);
    assert.deepEqual(native.invalidHTML,enhanced.invalidHTML);
    evidence.browser={nativeAndFetchExactBytes:native.html.length,sha256:digest(native.html),
        nativeSelectionRetained:native.selectionRetained,enhancedSelectionRetained:enhanced.selectionRetained,
        enhanced422Retained:true,native422DraftRetained:true,nativeAndFetch422ExactBytes:native.invalidHTML.length,fileBytes:bytes.length};
    await idle();
    const valid=await check('raw valid',200,multipart(normal),type,{},'/preview','POST',true);
    assert.deepEqual(valid.body,native.html);
    const quoted='fixture:quoted';
    await check('quoted boundary',200,multipart(normal,quoted),'multipart/form-data; boundary="'+quoted+'"',{},'/preview','POST',true);
    await check('wrong media type',415,Buffer.from('data'),'text/plain',{},'/preview','POST',false);
    await check('encoded body rejected',415,multipart(normal),type,{'content-encoding':'gzip'},'/preview','POST',false);
    await check('missing boundary',400,multipart(normal),'multipart/form-data',{},'/preview','POST',false);
    await check('invalid long boundary',400,multipart(normal),'multipart/form-data; boundary='+'a'.repeat(71),{},'/preview','POST',false);
    await check('duplicate boundary',400,multipart(normal),type+'; boundary=other',{},'/preview','POST',false);
    await check('wrong boundary body',400,multipart(normal),'multipart/form-data; boundary=other',{},'/preview','POST',true);
    await check('truncated multipart',400,multipart(normal).subarray(0,multipart(normal).length-12),type,{},'/preview','POST',true);
    await check('file field is text',422,multipart([field('attachment','not a file'),...normal.slice(1)]),type,{},'/preview','POST',true);
    await check('duplicate file',400,multipart([...normal,file('other.txt',bytes)]),type,{},'/preview','POST',true);
    await check('duplicate note',400,multipart([...normal,field('note','more')]),type,{},'/preview','POST',true);
    await check('unknown field',400,multipart([...normal,field('unknown','x')]),type,{},'/preview','POST',true);
    await check('invalid tag',400,multipart([...normal,field('tag','other')]),type,{},'/preview','POST',true);
    await check('empty file',422,multipart([file('empty.txt',Buffer.alloc(0)),...normal.slice(1)]),type,{},'/preview','POST',true);
    await check('oversized file',422,multipart([file('large.txt',Buffer.alloc(FILE_LIMIT+1,65)),...normal.slice(1)]),type,{},'/preview','POST',true);
    await check('unsupported declared type',422,multipart([file('data.bin',bytes,'application/octet-stream'),...normal.slice(1)]),type,{},'/preview','POST',true);
    await check('malformed UTF-8',422,multipart([file('bad.txt',Buffer.from([0xc3,0x28])),...normal.slice(1)]),type,{},'/preview','POST',true);
    await check('NUL file content',422,multipart([file('bad.txt',Buffer.from([65,0,66])),...normal.slice(1)]),type,{},'/preview','POST',true);
    const base=multipart([...normal,field('padding','')]).length;
    const exact=multipart([...normal,field('padding','x'.repeat(BODY_LIMIT-base))]);
    assert.equal(exact.length,BODY_LIMIT);
    await check('exact limit reaches parser',400,exact,type,{},'/preview','POST',true);
    await check('declared limit plus one',413,Buffer.concat([exact,Buffer.from('x')]),type,{},'/preview','POST',false);
    await chunkedOverflow();
    await check('unsupported method',405,Buffer.alloc(0),type,{},'/preview','PUT',false);
    await check('unknown path',404,Buffer.alloc(0),type,{},'/unknown','GET',false);
    await check('HEAD',200,Buffer.alloc(0),type,{},'/preview','HEAD',false);
    await timeout();
    await disconnect();
    await check('healthy follow-up',200,multipart(normal),type,{},'/preview','POST',true);
    assert.equal(stats.maxHeldBytes,BODY_LIMIT);
    assert.equal(stats.oversized,2);assert.equal(stats.aborted,1);
    evidence.final={...total(),maxHeldBytes:stats.maxHeldBytes};
    console.log(JSON.stringify({node:process.version,chrome:browser.version(),playwright:'1.64.1',...evidence},null,2));
}finally{await browser.close();await close();}
