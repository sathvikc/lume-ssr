import assert from 'node:assert/strict';
import { get } from 'node:http';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { startServer } from './server.mjs';

const chrome=process.argv[2];assert.ok(chrome,'Pass absolute Chrome path');
const modes=['progressive','resolved','ordered','recover'];
const tenantIds=['alpha','beta'];
const sha=value=>createHash('sha256').update(value).digest('hex');
async function eventually(check,label){
    for(let i=0;i<150;i++){const result=await check();if(result)return result;await delay(20);}
    throw Error('Timed out: '+label);
}
function wire(url){
    let res,body='',ended=false,failed=false;
    const request=get(url,{headers:{'accept-encoding':'identity'}},response=>{
        res=response;response.setEncoding('utf8');
        response.on('data',chunk=>body+=chunk);response.on('end',()=>ended=true);
        response.on('aborted',()=>failed=true);response.on('error',()=>failed=true);
    });
    request.on('error',()=>failed=true);
    return {body:()=>body,ended:()=>ended,failed:()=>failed,status:()=>res?.statusCode,headers:()=>res?.headers,
        destroy:()=>request.destroy()};
}
const opposite=id=>id==='alpha'?'beta':'alpha';
function verifyWire(r,id,mode){
    assert.equal(r.status(),200);assert.equal(r.failed(),false);
    const html=r.body();
    const other=opposite(id);
    assert.doesNotMatch(html,new RegExp('/assets/'+other+'/|data-tenant="'+other+'"|'+other+' (?:preview|data|recovery|logo|detail)'));
    assert.match(html,new RegExp('/assets/'+id+'/logo\\.svg'));
    assert.match(html,new RegExp('/assets/'+id+'/detail\\.svg'));
    assert.ok(html.includes(mode==='recover'?id+' recovery':id+' data &lt;marker&gt; &amp;copy;'));
    assert.equal((html.match(/loading="lazy"/g)??[]).length,2);
    assert.equal(r.headers()['cache-control'],'no-store');
    const csp=r.headers()['content-security-policy'];
    if(mode==='progressive'||mode==='recover'){
        const nonce=csp.match(/'nonce-([^']+)'/)?.[1];assert.ok(nonce);
        const scripts=[...html.matchAll(/<script nonce="([^"]+)"/g)].map(m=>m[1]);
        assert.ok(scripts.length>=2);assert.ok(scripts.every(value=>value===nonce));return {nonce,bytes:Buffer.byteLength(html)};
    }
    assert.equal(csp,"default-src 'none'; img-src 'self'; script-src 'none'");
    assert.doesNotMatch(html,/<script\b|data-lume-boundary|data-lume-chunk/);
    return {bytes:Buffer.byteLength(html),sha256:sha(html)};
}
function tools(origin){
    return {
        url:(mode,id,key)=>origin+'/page/'+mode+'/'+id+'/'+key,
        state:key=>fetch(origin+'/state/'+key).then(r=>r.json()),
        async release(key){assert.equal((await fetch(origin+'/release/'+key,{method:'POST'})).status,204);}
    };
}
async function httpProof(origin){
    const {url,state,release}=tools(origin), active=[];
    for(const mode of modes)for(const id of tenantIds){
        const key='wire-'+mode+'-'+id;active.push({id,mode,key,r:wire(url(mode,id,key))});
    }
    await eventually(async()=>(await Promise.all(active.map(x=>state(x.key)))).every(s=>s?.started===1),'all eight started');
    for(const x of active){
        if(x.mode!=='resolved')await eventually(()=>x.r.body().includes(x.id+' preview'),x.key+' shell');
        assert.doesNotMatch(x.r.body(),/id="detail"/);
        assert.equal(x.r.ended(),false);
    }
    for(const id of ['beta','alpha']){
        for(const x of active.filter(x=>x.id===id))await release(x.key);
        for(const x of active.filter(x=>x.id===id))await eventually(x.r.ended,x.key+' complete');
        if(id==='beta')for(const x of active.filter(x=>x.id==='alpha')){
            assert.equal(x.r.ended(),false);assert.doesNotMatch(x.r.body(),/id="detail"/);
        }
    }
    const results=[];
    const nonces=[];
    for(const x of active){
        const receipt=verifyWire(x.r,x.id,x.mode);
        if(receipt.nonce){nonces.push(receipt.nonce);delete receipt.nonce;receipt.nonceMatched=true;}
        const s=await state(x.key);assert.deepEqual(s,{tenant:x.id,started:1,finished:1,aborted:0});
        results.push({tenant:x.id,mode:x.mode,...receipt,state:s});
    }
    assert.equal(new Set(nonces).size,4);
    for(const id of tenantIds){
        const resolved=active.find(x=>x.id===id&&x.mode==='resolved').r.body();
        const ordered=active.find(x=>x.id===id&&x.mode==='ordered').r.body();
        assert.equal(resolved,ordered);
    }
    const head=await fetch(url('resolved','alpha','head'),{method:'HEAD'});
    assert.equal(head.status,200);assert.equal(await head.text(),'');assert.equal(await state('head'),null);
    for(const name of ['content-type','cache-control','content-security-policy']){
        assert.equal(head.headers.get(name),active.find(x=>x.mode==='resolved'&&x.id==='alpha').r.headers()[name]);
    }
    for(const method of ['GET','HEAD']){
        assert.equal((await fetch(url('ordered','unknown','missing'),{method})).status,404);
        const duplicate=await fetch(url('resolved','alpha','wire-resolved-alpha'),{method});
        assert.equal(duplicate.status,503);
        if(method==='HEAD')assert.equal(await duplicate.text(),'');
    }
    return {results,distinctNonces:nonces.length,heldAlphaWhileBetaCompleted:true,headNoTask:true};
}
async function browserProof(origin,browser){
    const {url,state,release}=tools(origin), results=[];
    for(const mode of modes){
        const js=mode==='progressive'||mode==='recover';
        const contexts=await Promise.all(tenantIds.map(()=>browser.newContext({javaScriptEnabled:js})));
        try{
            const tasks=await Promise.all(contexts.map(async(context,index)=>{
                const id=tenantIds[index],key='browser-'+mode+'-'+id,assets=[];
                await context.route('**/*',r=>{
                    const u=new URL(r.request().url());
                    if(u.origin!==origin)return r.abort();
                    if(u.pathname.startsWith('/assets/'))assets.push(u.pathname);
                    return r.continue();
                });
                const page=await context.newPage();
                return {id,key,assets,page,navigation:page.goto(url(mode,id,key),{waitUntil:'commit'})};
            }));
            await eventually(async()=>(await Promise.all(tasks.map(x=>state(x.key)))).every(s=>s?.started===1),'browser starts');
            for(const t of tasks)if(mode!=='resolved'){
                await t.navigation;
                await t.page.getByRole('heading',{name:t.id+' preview'}).waitFor();
                assert.equal(await t.page.locator('#detail').count(),0);
            }
            for(const id of ['beta','alpha']){
                const t=tasks.find(x=>x.id===id);
                await release(t.key);await t.navigation;
                await t.page.locator('#detail').waitFor();
                if(id==='beta'&&mode!=='resolved')assert.equal(await tasks.find(x=>x.id==='alpha').page.locator('#detail').count(),0);
                const expectedAssets=['/assets/'+id+'/detail.svg','/assets/'+id+'/logo.svg'];
                await eventually(()=>expectedAssets.every(v=>t.assets.includes(v)),'tenant images requested');
                const dom=await t.page.locator('main').evaluate(main=>[...main.querySelectorAll('[data-tenant]')].map(el=>({
                    tenant:el.getAttribute('data-tenant'),lang:el.lang,theme:el.getAttribute('data-theme'),
                    image:el.querySelector('img').getAttribute('src'),alt:el.querySelector('img').alt,loading:el.querySelector('img').loading
                })));
                const lang=id==='alpha'?'en':'fr',theme=id==='alpha'?'light':'dark';
                assert.deepEqual(dom,['logo','detail'].map(asset=>({tenant:id,lang,theme,image:'/assets/'+id+'/'+asset+'.svg',alt:id+' '+asset,loading:'lazy'})));
                const text=await t.page.locator('#detail p').textContent();
                assert.equal(text,mode==='recover'?id+' recovery':id+' data <marker> &copy;');
                assert.equal(await t.page.locator('marker').count(),0);
                assert.ok(t.assets.every(asset=>expectedAssets.includes(asset)));
                if(!js)assert.equal(await t.page.locator('script').count(),0);
                results.push({mode,tenant:id,javaScript:js,dom,text,requestedAssets:[...new Set(t.assets)].sort()});
            }
        }finally{await Promise.all(contexts.map(ctx=>ctx.close()));}
    }
    return results;
}
async function unsafeProof(){
    const server=await startServer({unsafe:true}),{url,state,release}=tools(server.origin);
    try{
        const a=wire(url('progressive','alpha','bad-a'));
        await eventually(()=>a.body().includes('/assets/alpha/logo.svg'),'alpha initial shell');
        const b=wire(url('progressive','beta','bad-b'));
        await eventually(()=>b.body().includes('/assets/beta/logo.svg'),'beta initial shell');
        await release('bad-a');await eventually(a.ended,'alpha late render while beta plugin registered');
        assert.ok(a.body().includes('/assets/beta/detail.svg'));
        assert.ok(a.body().includes('alpha data &lt;marker&gt; &amp;copy;'));
        assert.doesNotMatch(a.body(),/\/assets\/alpha\/detail\.svg/);
        assert.equal(b.ended(),false);
        await release('bad-b');await eventually(b.ended,'beta completes');
        assert.ok(b.body().includes('/assets/beta/detail.svg'));
        assert.deepEqual(await state('bad-a'),{tenant:'alpha',started:1,finished:1,aborted:0});
        return {alphaShell:'/assets/alpha/logo.svg',alphaLate:'/assets/beta/detail.svg',expectedAlphaLate:'/assets/alpha/detail.svg',betaLate:'/assets/beta/detail.svg'};
    }finally{await server.close();}
}

const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
const server=await startServer();
let http,browserReceipt;
try{http=await httpProof(server.origin);browserReceipt=await browserProof(server.origin,browser);}
finally{await server.close();await browser.close();}
const unsafe=await unsafeProof();
console.log(JSON.stringify({node:process.version,chrome:browser.version(),http,browser:browserReceipt,unsafe},null,2));
