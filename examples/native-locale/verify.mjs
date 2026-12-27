import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import { readFile, writeFile, unlink, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { messages, initial, formatted, updated } from './view.js';

const [tools, playwright, executablePath, serverNode = process.execPath, output] = process.argv.slice(2);
const require = createRequire(join(tools,'package.json'));
const ts = require('typescript59');
const { h: peerH } = await import(pathToFileURL(require.resolve('preact')));
const { renderToString: peerRender } = await import(pathToFileURL(join(tools,'node_modules/preact-render-to-string/dist/index.mjs')));
const { chromium } = await import(pathToFileURL(playwright));
const source = await readFile(new URL('view.tsx',import.meta.url),'utf8');
const peerFile = join(tools,'native-locale-peer.mjs');
await writeFile(peerFile,ts.transpileModule(source,{compilerOptions:{
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,jsxImportSource:'preact'
}}).outputText);
const peer = await import(pathToFileURL(peerFile));
await unlink(peerFile);

// Independent native HTML structure and quoting, using the same fixture data.
const text = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const attr = s => text(s).replaceAll('"','&quot;');
const shell = (locale,body) => '<!doctype html><html lang="'+locale+'" dir="'+messages[locale].dir+
    '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>'+
    text(messages[locale].title)+'</title></head><body>'+body+'</body></html>';
assert.deepEqual(formatted('en'),{stock:'1,234.5',date:'January 2, 2027'});
assert.deepEqual(formatted('ar'),{stock:'١٬٢٣٤٫٥',date:'٢ يناير ٢٠٢٧'});
const comparisons = {};
for (const locale of ['en','ar']) {
    const m=messages[locale],display=formatted(locale);
    comparisons['/'+locale+'/native']=shell(locale,'<main><section><h1>'+text(m.title)+'</h1>'+
        '<nav aria-label="'+attr(m.languages)+'"><a href="/en/sync" lang="en" dir="ltr">English</a> · <a href="/ar/sync" lang="ar" dir="rtl">العربية</a></nav>'+
        '<p>'+text(m.product)+': <bdi id="mixed">'+text(initial.title)+'</bdi> (<bdi id="sku" dir="ltr">A-42</bdi>)</p>'+
        '<p>'+text(m.stock)+': <bdi id="stock">'+text(display.stock)+'</bdi></p><p>'+text(m.date)+': <time id="updated" datetime="'+updated+'">'+
        text(display.date)+'</time></p><form id="request" method="post" action="/'+locale+'/receipt">'+
        '<p><label for="title">'+text(m.titleLabel)+'</label> <input id="title" name="title" type="text" required maxlength="120" value="'+
        attr(initial.title)+'" dir="auto" dirname="title.dir"></p><p><label for="note">'+text(m.noteLabel)+'</label> '+
        '<textarea id="note" name="note" required maxlength="240" dir="auto" dirname="note.dir">'+text(initial.note)+'</textarea></p>'+
        '<button type="submit" id="submit" name="intent" value="preview">'+text(m.submit)+'</button></form></section><p id="status">'+text(m.ready)+'</p></main>');
    comparisons['/'+locale+'/preact']=shell(locale,peerRender(peerH(peer.Page,{locale,status:peerH(peer.Status,{locale})})));
}
const worker = fork(new URL('worker.mjs',import.meta.url),[],{execPath:serverNode,execArgv:['--unhandled-rejections=strict']});
const pending = new Map();let id=0;
worker.on('message',message=>{const p=pending.get(message.id);if(!p)return;pending.delete(message.id);
    if(message.error)p.reject(Error(message.error));else p.resolve(message.result);});
const fail=error=>{for(const p of pending.values())p.reject(error);pending.clear();};
worker.on('error',fail);worker.on('exit',(code,signal)=>fail(Error('Worker exited: '+(signal??code))));
const rpc=(command,value)=>new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});worker.send({id:key,command,value});});
const app = await rpc('start',{hold:true,comparisons});
const browser=await chromium.launch({executablePath,chromiumSandbox:true});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const measure=bytes=>({bytes:bytes.length,gzip:gzipSync(bytes).length,brotli:brotliCompressSync(bytes).length,sha256:hash(bytes)});
const edit={title:'قهوة & <Tea> 🍵',note:'Tea & "قهوة"\n<mark id="unexpected">x</mark>\nمرحبا é 🍵'};
const receipt={controllerNode:process.version,serverNode:app.node,browser:browser.version(),outputs:{},cases:{},negatives:{}};
const snapshot=page=>page.evaluate(()=>{
    const q=id=>document.querySelector('#'+id),dir=e=>getComputedStyle(e).direction;
    return {lang:document.documentElement.lang,rootDir:dir(document.documentElement),title:document.title,
        languages:[...document.querySelectorAll('nav a')].map(a=>[a.lang,dir(a)]),
        mixed:{text:q('mixed').textContent,direction:dir(q('mixed')),isolation:getComputedStyle(q('mixed')).unicodeBidi},
        sku:dir(q('sku')),stock:q('stock').textContent,date:q('updated').textContent,datetime:q('updated').getAttribute('datetime'),
        values:[q('title').value,q('note').value],directions:[dir(q('title')),dir(q('note'))]};
});
const fields=page=>page.evaluate(()=>[...new FormData(document.querySelector('#request'),document.querySelector('#submit'))]);
const directions=page=>page.evaluate(()=>['title','note'].map(id=>getComputedStyle(document.querySelector('#'+id)).direction));
async function activate(page){await page.locator('#submit').focus();await page.keyboard.press('Enter');}
async function context(js){
    const ctx=await browser.newContext({javaScriptEnabled:js,viewport:{width:390,height:640},deviceScaleFactor:1});
    const outside=[];await ctx.route('**/*',r=>{if(new URL(r.request().url()).origin===app.origin)return r.continue();outside.push(r.request().url());return r.abort();});
    return {ctx,page:await ctx.newPage(),outside};
}
try{
    for(const locale of ['en','ar']){
        const m=messages[locale],expected=formatted(locale);
        let sync;
        for(const mode of ['native','preact','sync','resolved','ordered']){
            const response=await fetch(app.origin+'/'+locale+'/'+mode);
            assert.equal(response.status,200);assert.equal(response.headers.get('content-language'),locale);
            const bytes=Buffer.from(await response.arrayBuffer());
            receipt.outputs[locale+'/'+mode]=measure(bytes);
            if(mode==='sync')sync=bytes;
            if(mode==='resolved')assert.deepEqual(bytes,sync);
        }
        const streamed=await fetch(app.origin+'/'+locale+'/progressive');
        const nonce=/script-src 'nonce-([^']+)'/.exec(streamed.headers.get('content-security-policy'))[1];
        const reader=streamed.body.getReader(),chunks=[];
        do {const part=await reader.read();assert.equal(part.done,false);chunks.push(Buffer.from(part.value));}
        while(!Buffer.concat(chunks).includes('id="waiting"'));
        assert.doesNotMatch(Buffer.concat(chunks).toString(),/id="status"/);
        await rpc('release');
        for(;;){const part=await reader.read();if(part.done)break;chunks.push(Buffer.from(part.value));}
        const complete=Buffer.concat(chunks).toString();
        assert.match(complete,/id="status"/);
        assert.equal(complete.split('nonce="'+nonce+'"').length-1,2);
        receipt.outputs[locale+'/progressive']={bytes:Buffer.byteLength(complete),shellBeforeStatus:true,matchingNonceScripts:2};
        let oracle,neutral;
        for(const [mode,js] of [['native',false],['preact',false],['sync',false],['resolved',false],['ordered',false],['progressive',false],['progressive',true]]){
            const {ctx,page,outside}=await context(js);
            const path='/'+locale+'/'+mode;
            const response=await page.goto(app.origin+path,{waitUntil:mode==='progressive'?'commit':'load'});
            assert.equal(response.status(),200);assert.equal(response.headers()['content-language'],locale);
            await page.locator('#title').waitFor();
            const before=await snapshot(page);
            oracle??=before;assert.deepEqual(before,oracle);
            assert.equal(before.lang,locale);assert.equal(before.rootDir,m.dir);assert.equal(before.title,m.title);
            assert.deepEqual(before.languages,[['en','ltr'],['ar','rtl']]);
            assert.deepEqual(before.mixed,{text:initial.title,direction:'ltr',isolation:'isolate'});
            assert.deepEqual(before.directions,['ltr','rtl']);assert.equal(before.sku,'ltr');
            assert.equal(before.stock,expected.stock);assert.equal(before.date,expected.date);assert.equal(before.datetime,updated);
            assert.equal(await page.getByRole('textbox',{name:m.titleLabel}).count(),1);
            assert.equal(await page.getByRole('textbox',{name:m.noteLabel}).count(),1);
            assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth),true);
            if(mode!=='progressive')assert.equal(await page.locator('script').count(),0);
            if(output&&locale==='ar'&&mode==='sync'){
                await mkdir(output,{recursive:true});
                const b=await page.screenshot({path:join(output,'arabic-form.png')});
                receipt.screenshot={file:'arabic-form.png',width:390,height:640,bytes:b.length,sha256:hash(b)};
            }
            if(locale==='ar'&&mode==='sync'){
                const count=(await rpc('submissions')).length;
                await page.locator('#title').fill('');
                await activate(page);
                assert.equal(await page.evaluate(()=>document.activeElement.id),'title');
                assert.equal((await rpc('submissions')).length,count);
                receipt.negatives.required={noSubmission:true,focus:'title'};
            }
            await page.locator('#title').fill('123 🍵');
            const neutralDirection=(await directions(page))[0];neutral??=neutralDirection;assert.equal(neutralDirection,neutral);
            await page.locator('#title').fill(edit.title);
            await page.locator('#title').focus();await page.keyboard.press('Tab');
            assert.equal(await page.evaluate(()=>document.activeElement.id),'note');
            await page.locator('#note').fill(edit.note);
            assert.deepEqual(await directions(page),['rtl','ltr']);
            const expectedFields=[['title',edit.title],['title.dir','rtl'],['note',edit.note],['note.dir','ltr'],['intent','preview']];
            assert.deepEqual(await fields(page),expectedFields);
            if(mode==='progressive'){
                await page.locator('#waiting').waitFor();
                await page.locator('#note').focus();
                await page.evaluate(()=>{window.testNote=document.querySelector('#note');});
                await rpc('release');
                await page.waitForLoadState('load');
                if(js)await page.locator('#status').waitFor();else assert.equal(await page.locator('#waiting').count(),1);
                assert.equal(await page.evaluate(()=>window.testNote===document.querySelector('#note')&&document.activeElement===window.testNote),true);
                assert.deepEqual(await fields(page),expectedFields);
            }
            const count=(await rpc('submissions')).length;
            await Promise.all([page.waitForURL('**/'+locale+'/receipt'),activate(page)]);
            const submissions=await rpc('submissions');
            assert.equal(submissions.length,count+1);
            const sent=submissions.at(-1);
            assert.equal(sent.locale,locale);assert.equal(sent.method,'POST');assert.equal(sent.valid,true);
            assert.deepEqual(sent.fields,expectedFields.map(([k,v])=>[k,v.replace(/\n/g,'\r\n')]));
            const returned=await page.evaluate(()=>{const title=document.querySelector('#receipt-title'),note=document.querySelector('#receipt-note');
                return {lang:document.documentElement.lang,dir:getComputedStyle(document.documentElement).direction,
                    title:title.textContent,note:note.textContent,titleDir:title.getAttribute('dir'),noteDir:note.getAttribute('dir'),
                    directions:[getComputedStyle(title).direction,getComputedStyle(note).direction],
                    unexpected:document.querySelectorAll('#unexpected').length,scripts:document.scripts.length};});
            assert.deepEqual(returned,{lang:locale,dir:m.dir,title:edit.title,note:edit.note,titleDir:'rtl',noteDir:'ltr',directions:['rtl','ltr'],unexpected:0,scripts:0});
            assert.deepEqual(outside,[]);
            receipt.cases[locale+'/'+mode+(mode==='progressive'?(js?'-js':'-no-js'):'')]={before,neutralDirection,fields:expectedFields,wire:sent.wire,returned,js};
            await ctx.close();
        }
    }
    // The native attributes are independent of the page's language.
    for(const mode of ['no-dirname','fixed','no-isolation']){
        const {ctx,page,outside}=await context(false);
        await page.goto(app.origin+'/ar/'+mode);
        const before=await snapshot(page);
        if(mode==='no-isolation'){
            assert.equal(before.mixed.direction,'rtl');assert.equal(before.mixed.isolation,'normal');
            receipt.negatives[mode]=before.mixed;
        }else{
            await page.locator('#title').fill(edit.title);await page.locator('#note').fill(edit.note);
            const expected=mode==='fixed'?['rtl','rtl']:['rtl','ltr'];
            assert.deepEqual(await directions(page),expected);
            const entries=await fields(page);
            if(mode==='no-dirname')assert.deepEqual(entries,[['title',edit.title],['note',edit.note],['intent','preview']]);
            else assert.deepEqual(entries,[['title',edit.title],['title.dir','rtl'],['note',edit.note],['note.dir','rtl'],['intent','preview']]);
            await Promise.all([page.waitForURL('**/ar/receipt'),activate(page)]);
            const metadata=await page.evaluate(()=>['receipt-title','receipt-note'].map(id=>{const el=document.querySelector('#'+id);return [el.getAttribute('dir'),getComputedStyle(el).direction];}));
            assert.deepEqual(metadata,mode==='fixed'?[['rtl','rtl'],['rtl','rtl']]:[['auto','rtl'],['auto','ltr']]);
            receipt.negatives[mode]={entries,metadata};
        }
        assert.deepEqual(outside,[]);await ctx.close();
    }
    const base=new URLSearchParams({title:edit.title,note:edit.note,intent:'preview','title.dir':'rtl','note.dir':'ltr'});
    for(const [name,mutation] of [['invalid-direction',f=>f.set('title.dir','auto')],['duplicate-direction',f=>f.append('title.dir','ltr')],
        ['markup-direction',f=>f.set('note.dir','" onfocus="x')]]){
        const f=new URLSearchParams(base);mutation(f);
        const response=await fetch(app.origin+'/ar/receipt',{method:'POST',body:f});
        assert.equal(response.status,422);receipt.negatives[name]=response.status;
    }
    assert.equal((await fetch(app.origin+'/unknown/sync')).status,404);
    assert.equal((await fetch(app.origin+'/ar/sync/extra')).status,404);
    console.log(JSON.stringify(receipt,null,2));
} finally {await browser.close();await rpc('close');}
