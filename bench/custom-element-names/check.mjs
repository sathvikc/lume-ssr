// Arguments: installed package root, comparator tools root, Chromium executable; optional candidate mode.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const [installed,tools,executablePath,mode='baseline'] = process.argv.slice(2);
const api = await import(pathToFileURL(join(installed,'src/index.js')));
const { chromium } = await import(pathToFileURL(join(tools,'node_modules/playwright-core/index.mjs')));
const require=createRequire(join(tools,'package.json'));
const {h:ph}=require('preact');
const {renderToString:preact}=require('preact-render-to-string');
const names=['inventory-card_v2','inventory-card.v2','inventory-card'];
const bad=['inventory.card','inventory_card','Inventory-card_v2','inventory-card.V2','x-card/','x-card>','x-card<','x-card=','x-card"','x-card\'','x-card\n','x-card\r','x-card\t','x-card\0','x-card:part','x-card!','x-card\u00a0part','x-card\u2028part','x-card\ud800'];
const data='"><img src=x onerror=alert(1)> & "note"';
const child=(h,name)=>h(name,{'data-note':data},
    h('template',{shadowrootmode:'open'},h('form',{action:'/receipt',method:'get'},h('label',{for:'quantity'},'Quantity'),
        h('input',{id:'quantity',name:'quantity',value:'2',required:true}),h('button',{type:'submit'},'Submit'),h('slot',null))),
    h('p',null,data));
const baseline=names.map(name=>{try{return {name,html:String(child(api.h,name))}}catch(e){return {name,error:e.message}}});
if(mode==='baseline') { assert.ok(baseline[0].error&&baseline[1].error); }
else assert.ok(baseline.every(x=>x.html));
for(const name of bad) assert.throws(()=>api.h(name,null),/Invalid tag name/);
const head='<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Custom elements</title></head><body>';
const end='</body></html>';
const reference=names.map(name=>preact(child(ph,name))).join('');
const bodies={preact:head+reference+end};
if(mode==='candidate'){
    const body=()=>api.h('main',null,names.map(name=>child(api.h,name)));
    const sync=api.renderToString(body);
    const resolved=await new Response(api.renderToStream(body,undefined,{progressive:false})).text();
    assert.equal(resolved,sync);
    const ordered=await api.sequenceResponse(async function*(){for(const name of names)yield child(api.h,name);},
        {before:()=>api.raw(head+'<main>'),after:()=>api.raw('</main>'+end)}).text();
    assert.equal(ordered,head+sync+end);
    const p=await api.htmlResponse(()=>api.h('main',null,api.h(api.Suspense,{fallback:api.h('p',{id:'waiting'},'Loading')},
        Promise.resolve().then(()=>names.map(name=>child(api.h,name))))),{nonce:'test-nonce'}).text();
    assert.ok(p.includes('data-lume-chunk')); assert.ok(p.includes('data-lume-boundary'));
    bodies.sync=head+sync+end; bodies.resolved=head+resolved+end; bodies.ordered=ordered; bodies.progressive=head+p+end;
}
// Native manual markup independent of JSX factory (fixed tags and escaped data).
const manual=names.map(name=>'<'+name+' data-note="&quot;&gt;&lt;img src=x onerror=alert(1)&gt; &amp; &quot;note&quot;">'
    +'<template shadowrootmode="open"><form action="/receipt" method="get"><label for="quantity">Quantity</label><input id="quantity" name="quantity" value="2" required><button type="submit">Submit</button><slot></slot></form></template>'
    +'<p>&quot;&gt;&lt;img src=x onerror=alert(1)&gt; &amp; &quot;note&quot;</p></'+name+'>').join('');
bodies.native=head+manual+end;
let release, streamed;
const server=createServer(async(req,res)=>{
    res.setHeader('content-type','text/html; charset=utf-8');
    const url=new URL(req.url,'http://localhost');
    if(url.pathname==='/receipt') return res.end('Quantity '+url.searchParams.get('quantity'));
    const key=url.pathname.slice(1);
    res.setHeader('content-security-policy', key==='progressive'?"default-src 'none'; script-src 'nonce-test-nonce'; style-src 'unsafe-inline'; form-action 'self'":"default-src 'none'; script-src 'none'; form-action 'self'");
    if(key==='progressive') {
        const gate=new Promise(resolve=>{release=resolve;});
        const response=api.htmlResponse(()=>api.h('main',null,api.h(api.Suspense,{fallback:api.h('p',{id:'waiting'},'Loading')},
            gate.then(()=>names.map(name=>child(api.h,name))))),{nonce:'test-nonce'});
        const reader=response.body.getReader(), decoder=new TextDecoder();
        const chunks=[];
        res.write(head);
        try {
            for(;;){const {done,value}=await reader.read();if(done)break;chunks.push(decoder.decode(value));res.write(value);}
            streamed=chunks;
            res.end(end);
        }catch(error){res.destroy(error);}
        return;
    }
    res.end(bodies[key]??'');
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath,args:['--no-sandbox']});
const observations={};
try{
    for(const key of Object.keys(bodies)){
        const context=await browser.newContext({javaScriptEnabled:key==='progressive'});
        const page=await context.newPage();
        const dialogs=[];page.on('dialog',d=>{dialogs.push(d.message());d.dismiss();});
        await page.goto(url+'/'+key,{waitUntil:key==='progressive'?'commit':'load'});
        if(key==='progressive') {
            await page.locator('#waiting').waitFor();
            assert.equal(await page.locator(names[0]).count(),0);
            release();
        }
        if(key==='progressive') await page.waitForFunction(names=>names.every(name=>!!document.getElementsByTagName(name)[0]?.shadowRoot),names);
        const snapshot=await page.evaluate(names=>names.map(name=>{
            const el=document.getElementsByTagName(name)[0],r=el.shadowRoot;
            return {name:el.localName,ns:el.namespaceURI,note:el.getAttribute('data-note'),text:el.querySelector('p').textContent,value:r.querySelector('input').value,slot:r.querySelector('slot').assignedNodes().length,children:r.querySelectorAll('input').length,images:el.querySelectorAll('img').length};
        }),names);
        assert.deepEqual(snapshot,names.map(name=>({name,ns:'http://www.w3.org/1999/xhtml',note:data,text:data,value:'2',slot:1,children:1,images:0})));
        assert.deepEqual(dialogs,[]);
        await page.locator(names[0].replace('.','\\.')+' input').fill('7');
        await page.locator(names[0].replace('.','\\.')+' button').click();
        await page.waitForURL('**/receipt?quantity=7');
        assert.equal(await page.locator('body').innerText(),'Quantity 7');
        observations[key]={snapshot,form:'quantity=7',bytes:Buffer.byteLength(bodies[key])};
        if(key==='progressive'){
            assert.equal(head+streamed.join('')+end,bodies.progressive);
            assert.equal(streamed.length,2);
            observations[key].chunks=streamed.map(x=>Buffer.byteLength(x));
        }
        await context.close();
    }
    if(mode==='candidate'){
        const blocked=await browser.newContext({javaScriptEnabled:false});
        const page=await blocked.newPage();
        await page.goto(url+'/progressive',{waitUntil:'commit'});
        await page.locator('#waiting').waitFor();
        release();
        await page.waitForLoadState('load');
        assert.equal(await page.locator('#waiting').count(),1);
        assert.equal(await page.locator(names[0]).count(),0);
        observations.progressiveNoJS={fallback:true,customElements:0};
        await blocked.close();
    }
    // Registry is exercised separately, with actual parsed DSD and existing edited state.
    const context=await browser.newContext();
    const page=await context.newPage();
    await page.goto(url+'/'+(mode==='candidate'?'sync':'native'));
    const upgraded=await page.evaluate(names=>names.map(name=>{
        const el=document.getElementsByTagName(name)[0],root=el.shadowRoot,input=root.querySelector('input'); input.value='9';
        class Card extends HTMLElement { connectedCallback(){this.setAttribute('data-upgraded','yes');} }
        customElements.define(name,Card);
        return {name,defined:el instanceof Card,rootRetained:root===el.shadowRoot,inputRetained:input===root.querySelector('input'),value:input.value,upgraded:el.dataset.upgraded};
    }),names);
    assert.deepEqual(upgraded,names.map(name=>({name,defined:true,rootRetained:true,inputRetained:true,value:'9',upgraded:'yes'})));
    console.log(JSON.stringify({mode,browser:browser.version(),node:process.version,baseline,invalid:bad.length,observations,upgraded},null,2));
    await context.close();
}finally{await browser.close();await new Promise(r=>server.close(r));}
