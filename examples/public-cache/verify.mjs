import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { request } from 'node:http';
import { chromium } from 'playwright';
import { entityTags } from './app.mjs';
import { startServer } from './server.mjs';
import { htmlResponse } from 'lume-ssr';

const chrome=process.argv[2];
if(!chrome)throw Error('Pass absolute Chrome executable path');
const {app,origin,close}=await startServer();
const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const sign=bytes=>'"'+hash(bytes)+'"';
const cases=[];
function wire(path,headers={},method='GET') {
    return new Promise((resolve,reject)=>{
        const req=request(origin+path,{method,headers},res=>{
            const chunks=[];
            res.on('data',chunk=>chunks.push(chunk));
            res.on('error',reject);
            res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,bytes:Buffer.concat(chunks),complete:res.complete}));
        });
        req.on('error',reject);
        req.setTimeout(5000,()=>req.destroy(Error('HTTP timeout')));
        req.end();
    });
}
const requestHeaders=(locale,encoding)=>({'accept-language':locale,'accept-encoding':encoding});
const vary='Accept-Language, Accept-Encoding';
function record(name,response) {
    cases.push({name,status:response.status,bytes:response.bytes.length,etag:response.headers.etag??null});
}
async function expect(name,path,headers,status,method='GET') {
    const response=await wire(path,headers,method);
    assert.equal(response.status,status,name);assert(response.complete,name);
    if(method==='HEAD'||status!==200)assert.equal(response.bytes.length,0,name);
    record(name,response);return response;
}
function verify304(response,original) {
    for(const key of ['etag','vary','cache-control','content-security-policy'])assert.equal(response.headers[key],original.headers[key]);
    assert(response.headers.date);
    assert.equal(response.headers['content-length'],undefined);
    assert.equal(response.headers['transfer-encoding'],undefined);
    assert.equal(response.headers['content-encoding'],undefined);
}
function verifyHead(response,original) {
    for(const key of ['etag','vary','cache-control','content-length','content-type','content-language','content-encoding','content-security-policy'])assert.equal(response.headers[key],original.headers[key]);
}
const variants=[['en','identity'],['en','gzip'],['fr','identity'],['fr','gzip']];
const key=(locale,encoding)=>locale+':'+encoding;
async function pageVariants(revision) {
    const results=await Promise.all(variants.map(async([locale,encoding])=>{
        const headers=requestHeaders(locale,encoding);
        const result=await wire('/catalog',headers);
        assert.equal(result.status,200);assert(result.complete);
        assert.equal(result.headers['content-language'],locale);
        assert.equal(result.headers.vary,vary);
        assert.equal(result.headers['content-length'],String(result.bytes.length));
        assert.equal(result.headers.etag,sign(result.bytes));
        assert.equal(result.headers['cache-control'],'public, no-cache, no-transform');
        const decoded=encoding==='gzip'?gunzipSync(result.bytes):result.bytes;
        assert.equal(result.headers['content-encoding'],encoding==='gzip'?'gzip':undefined);
        assert.match(decoded.toString(),new RegExp('<html lang="'+locale+'">'));
        assert.match(decoded.toString(),new RegExp('data-revision="'+revision+'"'));
        assert.match(decoded.toString(),/&lt;sample&gt; &amp; café/);
        assert.doesNotMatch(decoded.toString(),/<script\b|<sample>/);
        const direct=await app.fetch(new Request(origin+'/catalog',{headers}));
        assert.equal(direct.status,200);
        assert.equal(direct.headers.get('etag'),result.headers.etag);
        assert.deepEqual(Buffer.from(await direct.arrayBuffer()),result.bytes);
        return [key(locale,encoding),{result,decoded,headers}];
    }));
    const map=new Map(results);
    assert.equal(new Set(results.map(([,v])=>v.result.headers.etag)).size,4);
    for(const locale of ['en','fr'])assert.deepEqual(map.get(key(locale,'gzip')).decoded,map.get(key(locale,'identity')).decoded);
    return map;
}
const receipts=map=>Object.fromEntries([...map].map(([name,v])=>[name,{wireBytes:v.result.bytes.length,decodedBytes:v.decoded.length,etag:v.result.headers.etag,decodedSHA256:hash(v.decoded)}]));
try {
    assert.throws(()=>htmlResponse('x',{status:304}),/status that permits a body/);
    assert.deepEqual(entityTags(' , W/"comma,inside", "second",, '),['W/"comma,inside"','"second"']);
    assert.equal(entityTags(' * '),'*');
    assert.deepEqual(entityTags(' , , '),[]);
    for(const malformed of ['*,"x"','"unterminated','w/"lower"','"a" "b"'])assert.throws(()=>entityTags(malformed),RangeError);
    assert.deepEqual(app.counts,{publicRenders:2,privateRenders:0});
    const one=await pageVariants(1);
    for(const [locale,encoding] of variants){
        const name=key(locale,encoding),entry=one.get(name),etag=entry.result.headers.etag;
        const original=entry.result,headers=entry.headers;
        verifyHead(await expect(name+' HEAD','/catalog',headers,200,'HEAD'),original);
        for(const [kind,validator] of [['strong',etag],['weak','W/'+etag],['list','"comma,inside", W/'+etag],['wildcard','*']]){
            verify304(await expect(name+' '+kind,'/catalog',{...headers,'if-none-match':validator},304),original);
        }
        verify304(await expect(name+' HEAD weak','/catalog',{...headers,'if-none-match':'W/'+etag},304,'HEAD'),original);
        const other=one.get(key(locale,encoding==='gzip'?'identity':'gzip')).result.headers.etag;
        assert.deepEqual((await expect(name+' encoding mismatch','/catalog',{...headers,'if-none-match':other},200)).bytes,original.bytes);
        const otherLocale=one.get(key(locale==='en'?'fr':'en',encoding)).result.headers.etag;
        assert.deepEqual((await expect(name+' locale mismatch','/catalog',{...headers,'if-none-match':otherLocale},200)).bytes,original.bytes);
        const immutable=await wire('/catalog/v1',headers);
        assert.deepEqual(immutable.bytes,original.bytes);
        assert.equal(immutable.headers['cache-control'],'public, max-age=31536000, immutable, no-transform');
        verify304(await expect(name+' immutable validation','/catalog/v1',{...headers,'if-none-match':etag},304),immutable);
    }
    // Multiple field lines are combined as a list; a comma in a quoted tag is not a separator.
    const en=one.get('en:identity'), etag=en.result.headers.etag, headers=en.headers;
    verify304(await expect('repeated If-None-Match','/catalog',{...headers,'if-none-match':['"comma,inside"','W/'+etag]},304),en.result);
    await expect('If-Match takes precedence','/catalog',{...headers,'if-match':'"none"','if-none-match':etag},412);
    await expect('empty If-None-Match list','/catalog',{...headers,'if-none-match':', ,'},200);
    await expect('empty If-Match list','/catalog',{...headers,'if-match':', ,'},412);
    await expect('If-Match requires strong','/catalog',{...headers,'if-match':'W/'+etag},412);
    await expect('If-Match strong','/catalog',{...headers,'if-match':etag},200);
    await expect('If-Match wildcard','/catalog',{...headers,'if-match':'*'},200);
    await expect('date ignored, validator differs','/catalog',{...headers,'if-none-match':'"stale"','if-modified-since':'Wed, 21 Oct 2099 07:28:00 GMT'},200);
    await expect('malformed entity tag','/catalog',{...headers,'if-none-match':'*,"x"'},400);
    await expect('missing resource','/catalog/v2',{'if-none-match':'*'},404);
    const method=await expect('unsupported method','/catalog',{'if-none-match':'*'},405,'POST');
    assert.equal(method.headers.allow,'GET, HEAD');
    const weighted=await wire('/catalog',{'accept-language':'en;q=0.2, fr;q=0.8','accept-encoding':'gzip;q=0.2, identity;q=1'});
    assert.equal(weighted.headers.etag,one.get('fr:identity').result.headers.etag);
    const unknownCoding=await wire('/catalog',{'accept-encoding':'x-custom_v1, identity'});
    assert.equal(unknownCoding.headers.etag,en.result.headers.etag);
    await expect('no acceptable language','/catalog',{'accept-language':'en;q=0, fr;q=0'},406);
    await expect('no acceptable encoding','/catalog',{'accept-encoding':'gzip;q=0, identity;q=0'},406);
    const privateOne=await wire('/private',{cookie:'viewer=alice','if-none-match':etag});
    const privateTwo=await wire('/private',{cookie:'viewer=bob','if-none-match':etag});
    for(const [response,viewer] of [[privateOne,'alice'],[privateTwo,'bob']]){
        assert.equal(response.status,200);
        assert.match(response.bytes.toString(),new RegExp('id="viewer">'+viewer+'</p>'));
        assert.equal(response.headers['cache-control'],'private, no-store');
        assert.equal(response.headers.vary,'Cookie');assert.equal(response.headers.etag,undefined);
    }
    const publicCookie=await wire('/catalog',{...headers,cookie:'viewer=bob'});
    assert.deepEqual(publicCookie.bytes,en.result.bytes);
    assert.equal(publicCookie.headers.etag,etag);
    await expect('private HEAD','/private',{cookie:'viewer=bob'},200,'HEAD');
    const private304=await expect('private wildcard','/private',{'if-none-match':'*'},304);
    assert.equal(private304.headers['cache-control'],'private, no-store');
    assert.equal(private304.headers.etag,undefined);
    assert.deepEqual(app.counts,{publicRenders:2,privateRenders:2});

    // In-process publication is not an HTTP mutation endpoint. A request
    // that already selected the old snapshot retains those exact bytes.
    const before=await app.fetch(new Request(origin+'/catalog',{headers}));
    const publication=app.publish(2);
    const during=await app.fetch(new Request(origin+'/catalog',{headers}));
    await publication;
    assert.deepEqual(Buffer.from(await before.arrayBuffer()),en.result.bytes);
    assert.deepEqual(Buffer.from(await during.arrayBuffer()),en.result.bytes);
    const two=await pageVariants(2);
    for(const [locale,encoding] of variants){
        const name=key(locale,encoding),old=one.get(name),fresh=two.get(name);
        assert.notEqual(old.result.headers.etag,fresh.result.headers.etag);
        assert.deepEqual((await expect(name+' stale revision','/catalog',{...old.headers,'if-none-match':old.result.headers.etag},200)).bytes,fresh.result.bytes);
        const oldVersion=await wire('/catalog/v1',old.headers);
        assert.deepEqual(oldVersion.bytes,old.result.bytes);
        verify304(await expect(name+' old immutable still valid','/catalog/v1',{...old.headers,'if-none-match':old.result.headers.etag},304),oldVersion);
    }
    assert.deepEqual(app.counts,{publicRenders:4,privateRenders:2});

    const context=await browser.newContext({javaScriptEnabled:false,extraHTTPHeaders:{'Accept-Language':'fr'}});
    try{
        await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
        const page=await context.newPage();
        const response=await page.goto(origin+'/catalog');
        assert.equal(response.status(),200);
        assert.equal(response.headers()['content-language'],'fr');
        assert.match(response.headers()['content-security-policy'],/script-src 'none'/);
        assert.equal(await page.locator('html').getAttribute('lang'),'fr');
        assert.equal(await page.getByRole('heading',{name:'Catalogue public'}).count(),1);
        assert.equal(await page.locator('[data-revision]').textContent(),'Stocks de thé & café: 15');
        assert.equal(await page.locator('#label').textContent(),'<sample> & café');
        assert.equal(await page.locator('script,sample').count(),0);
    }finally{await context.close();}
    assert.deepEqual(app.counts,{publicRenders:4,privateRenders:2});
    console.log(JSON.stringify({node:process.version,browser:browser.version(),playwright:'1.64.1',versions:{v1:receipts(one),v2:receipts(two)},cases,publicRenders:app.counts.publicRenders,privateRenders:app.counts.privateRenders,
        atomicPublication:true,parallelVariantIsolation:true,browserNoJS:true,privateIsolation:true},null,2));
}finally{await browser.close();await close();}
