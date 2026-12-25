import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createHash } from 'node:crypto';
import { parse } from 'parse5';
import { chromium } from 'playwright';
import { load } from './corpus.mjs';

const [baseline,candidate,chrome]=process.argv.slice(2);
if(!baseline||!candidate||!chrome)throw Error('Pass absolute installed old/new consumers and Chrome executable');
const old=await load(baseline),fresh=await load(candidate);
const heading='before ',ending=' <img src=x onerror=alert(1)> &copy; café';
const requested='🍵';
const ids=['html','area','svg','math'];
const wrappers=[
    ['<p id="html">','</p>'],
    ['<textarea id="area">','</textarea>'],
    ['<svg xmlns="http://www.w3.org/2000/svg"><text id="svg">','</text></svg>'],
    ['<math><mtext id="math">','</mtext></math>']
];
const head='<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Unicode</title></head><body><main>';
const tail='</main></body></html>';
function* fragments(api){
    yield api.raw(head);
    for(const [open,close] of wrappers){
        yield api.raw(open);
        yield [heading,Promise.resolve(requested[0])];
        yield '';
        yield Promise.resolve([requested[1],ending]);
        yield api.raw(close);
    }
    yield api.raw(tail);
}
function sequence(api){
    return api.renderSequence(async function*(){yield* fragments(api);});
}
const buffered=Buffer.from(await fresh.renderToString(fresh.h(fresh.Fragment,null,...fragments(fresh))));
const oldBuffered=Buffer.from(await old.renderToString(old.h(old.Fragment,null,...fragments(old))));
assert.deepEqual(oldBuffered,buffered);
const oldResolved=Buffer.from(await new Response(old.renderToStream(()=>old.h(old.Fragment,null,...fragments(old)),{}, {progressive:false})).arrayBuffer());
assert.deepEqual(oldResolved,buffered);
const headers={'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; script-src 'none'; base-uri 'none'",'cache-control':'no-store'};
const server=createServer(async(req,res)=>{
    res.writeHead(200,headers);
    if(req.url==='/buffered'){res.end(buffered);return;}
    try{await pipeline(Readable.fromWeb(sequence(req.url==='/old'?old:fresh)),res);}
    catch{res.destroy();}
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
const context=await browser.newContext({javaScriptEnabled:false});
await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
const NS=['http://www.w3.org/1999/xhtml','http://www.w3.org/1999/xhtml','http://www.w3.org/2000/svg','http://www.w3.org/1998/Math/MathML'];
function parsed(bytes){
    const map={};
    const content=node=>node.nodeName==='#text'?node.value:(node.childNodes??[]).map(content).join('');
    function walk(node){
        const id=node.attrs?.find(a=>a.name==='id')?.value;
        if(id)map[id]={text:content(node),namespace:node.namespaceURI};
        for(const child of node.childNodes??[])walk(child);
    }
    walk(parse(bytes.toString('utf8')));
    return map;
}
const expect=character=>Object.fromEntries(ids.map((id,i)=>[id,{text:heading+character+ending,namespace:NS[i]}]));
try{
    const receipts={};
    for(const route of ['old','new','buffered']){
        const response=await fetch(origin+'/'+route);
        assert.equal(response.status,200);
        assert.match(response.headers.get('content-security-policy'),/script-src 'none'/);
        const bytes=Buffer.from(await response.arrayBuffer());
        const expected=expect(route==='old'?'��':requested);
        if(route==='new'||route==='buffered')assert.deepEqual(bytes,buffered);
        const parser=parsed(bytes);assert.deepEqual(parser,expected);
        const page=await context.newPage();
        const navigation=await page.goto(origin+'/'+route);
        assert.equal(navigation.status(),200);
        assert.equal(await page.locator('script,img').count(),0);
        const dom=Object.fromEntries(await Promise.all(ids.map(async id=>[id,await page.locator('#'+id).evaluate(el=>({
            text:el.textContent,namespace:el.namespaceURI
        }))])));
        assert.deepEqual(dom,expected);
        assert.equal(await page.locator('#area').inputValue(),expected.area.text);
        receipts[route]={bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),parser,dom,noScriptOrImage:true};
        await page.close();
    }
    console.log(JSON.stringify({node:process.version,chrome:browser.version(),playwright:'1.64.1',parse5:'8.0.0',receipts},null,2));
}finally{
    await context.close();await browser.close();
    server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
