import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { startServer } from './server.mjs';
import { literal } from './view.js';

const chrome=process.argv[2];assert.ok(chrome,'Pass an absolute Chrome executable path');
const server=await startServer(), browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
const results=[];
function deadline(promise,label){
    let timer;
    return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timed out: '+label)),8000);})]).finally(()=>clearTimeout(timer));
}
async function pageFor(js=true){
    const context=await browser.newContext({javaScriptEnabled:js});
    const blocked=[],errors=[];
    await context.route('**/*',route=>{
        if(new URL(route.request().url()).origin===server.origin)return route.continue();
        blocked.push(route.request().url());return route.abort();
    });
    // Harness listener only; never inserted in server HTML and never uses a sink or policy.
    if(js)await context.addInitScript(()=>{
        globalThis.__violations=[];
        document.addEventListener('securitypolicyviolation',event=>__violations.push({
            directive:event.effectiveDirective,disposition:event.disposition,blocked:event.blockedURI
        }));
    });
    const page=await context.newPage();
    page.setDefaultTimeout(8000);page.on('pageerror',error=>errors.push(error.name));
    return {context,page,blocked,errors};
}
const violations=page=>page.evaluate(()=>globalThis.__violations);
function receipt(task){
    const html=task.html();
    assert.deepEqual(task.errors,[]);
    return {bytes:Buffer.byteLength(html),normalizedSha256:createHash('sha256').update(html.replaceAll(task.nonce,'NONCE')).digest('hex'),
        scripts:(html.match(/<script\b/g)??[]).length};
}
function checkPolicy(response,nonce,js){
    const csp=response.headers()['content-security-policy'];
    assert.ok(csp.includes("require-trusted-types-for 'script'; trusted-types 'none'"));
    assert.ok(csp.includes(js?"script-src 'nonce-"+nonce+"' 'strict-dynamic'":"script-src 'none'"));
    assert.ok(csp.includes("style-src 'none'; style-src-attr 'unsafe-inline'"));
    assert.equal(response.headers()['cache-control'],'no-store');
}
async function noViolations(page){
    assert.deepEqual(await violations(page),[]);
    const tt=await page.evaluate(()=>({supported:!!(window.trustedTypes&&trustedTypes.createPolicy),defaultPolicy:trustedTypes.defaultPolicy===null}));
    assert.deepEqual(tt,{supported:true,defaultPolicy:true});
}
async function enforceControl(){
    const task=server.prepare('negative'),{context,page,errors,blocked}=await pageFor();
    try{
        const response=await page.goto(task.url);checkPolicy(response,task.headerNonce,true);
        const probe=await page.evaluate(()=>globalThis.__negative);
        assert.deepEqual(probe,{supported:true,sink:'TypeError',policy:'TypeError'});
        await page.waitForFunction(()=>__violations.length>=2);
        const events=await violations(page);
        assert.deepEqual(events.map(v=>v.directive).sort(),['require-trusted-types-for','trusted-types']);
        assert.ok(events.every(v=>v.disposition==='enforce'));
        assert.equal(await page.locator('#sink').textContent(),'unchanged');
        assert.equal(await page.locator('#sink b').count(),0);
        assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
        return {mode:'enforcement-control',probe,events,unchanged:true,...receipt(task)};
    }finally{await context.close();}
}
async function progressive(order){
    const task=server.prepare('progressive'),{context,page,errors,blocked}=await pageFor();
    try{
        const response=await page.goto(task.url,{waitUntil:'commit'});checkPolicy(response,task.headerNonce,true);
        await page.locator('#parent-wait').waitFor();await page.locator('#sibling-wait').waitFor();
        assert.equal(await page.locator('#child-final').count(),0);
        const input=await page.locator('#outside').elementHandle();await page.locator('#outside').fill('edited & <note>');await page.locator('#outside').focus();
        task.release('sibling');await page.locator('#sibling-final').waitFor();
        assert.equal(await page.locator('#sibling-final').textContent(),literal);
        assert.equal(await page.locator('#parent-wait').count(),1);
        if(order==='child-first'){
            task.release('child');await delay(60);
            assert.equal(await page.locator('#child-final').count(),0);
            task.release('parent');
        }else if(order==='parent-first'){
            task.release('parent');await page.locator('#parent-final').waitFor();await page.locator('#child-wait').waitFor();
            assert.equal(await page.locator('#child-final').count(),0);task.release('child');
        }else{
            task.reject('parent');await page.locator('#recovered').waitFor();
            assert.equal(await page.locator('#recovered').textContent(),literal);task.release('child');
        }
        if(order!=='recover'){
            await page.locator('#child-final').waitFor();
            assert.equal(await page.locator('#child-final').textContent(),literal);
            assert.equal(await page.locator('#parent-value').textContent(),literal);
        }else assert.equal(await page.locator('#child-final,#parent-final').count(),0);
        await page.waitForLoadState('load');await deadline(task.finished.promise,'body finished');
        assert.equal(await page.locator('template[data-lume-chunk],[data-lume-boundary]').count(),0);
        assert.equal(await page.locator('img,[onerror]').count(),0);
        assert.equal(await page.locator('#outside').inputValue(),'edited & <note>');
        assert.equal(await input.evaluate(node=>node===document.querySelector('#outside')&&node===document.activeElement),true);
        const scripts=await page.locator('script').evaluateAll(nodes=>nodes.map(node=>node.nonce));
        assert.equal(scripts.length,order==='recover'?3:4);
        assert.ok(scripts.every(n=>n===task.nonce));
        await delay(60); // Let queued violation events reach the harness.
        await noViolations(page);assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
        return {mode:order,independentFirst:true,escapedText:true,stableEditedInput:true,nonceMatched:true,violations:[],...receipt(task)};
    }finally{await context.close();}
}
async function wrongNonce(){
    const task=server.prepare('wrong-nonce'),{context,page,errors,blocked}=await pageFor();
    try{
        const response=await page.goto(task.url,{waitUntil:'commit'});checkPolicy(response,task.headerNonce,true);
        await page.locator('#parent-wait').waitFor();
        for(const name of ['child','parent','sibling'])task.release(name);
        await page.waitForLoadState('load');await deadline(task.finished.promise,'wrong nonce body');
        await page.waitForFunction(()=>__violations.length>=4);
        assert.equal(await page.locator('#parent-wait').count(),1);assert.equal(await page.locator('#sibling-wait').count(),1);
        assert.equal(await page.locator('#child-final,#sibling-final').count(),0);
        const events=await violations(page);
        assert.equal(events.length,4);
        assert.ok(events.every(v=>v.directive==='script-src-elem'&&v.disposition==='enforce'));
        assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
        return {mode:'wrong-nonce',fallbackRemained:true,events,...receipt(task)};
    }finally{await context.close();}
}
async function scriptFree(mode){
    const task=server.prepare(mode),{context,page,errors,blocked}=await pageFor(false);
    try{
        const navigation=page.goto(task.url,{waitUntil:'commit'});
        await deadline(task.started.promise,'script-free start');
        if(mode==='ordered'){
            const response=await navigation;checkPolicy(response,task.headerNonce,false);
            await page.getByRole('heading',{name:'Report'}).waitFor();assert.equal(await page.locator('.row').count(),0);
        }
        for(const name of ['child','parent','sibling'])task.release(name);
        const response=await navigation;checkPolicy(response,task.headerNonce,false);
        await page.waitForLoadState('load');await deadline(task.finished.promise,'script-free body');
        if(mode==='resolved'){
            for(const id of ['child-final','parent-value','sibling-final'])assert.equal(await page.locator('#'+id).textContent(),literal);
        }else{
            assert.deepEqual(await page.locator('.row').allTextContents(),[literal,literal,literal]);
            assert.equal(await page.locator('#complete').textContent(),'Complete');
        }
        assert.equal(await page.locator('script,template,[data-lume-boundary],img,[onerror]').count(),0);
        assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
        return {mode,javaScript:false,escapedText:true,completed:true,...receipt(task)};
    }finally{await context.close();}
}
try{
    results.push(await enforceControl());
    for(const order of ['child-first','parent-first','recover'])results.push(await progressive(order));
    results.push(await wrongNonce());
    for(const mode of ['resolved','ordered'])results.push(await scriptFree(mode));
    console.log(JSON.stringify({node:process.version,chrome:browser.version(),results},null,2));
}finally{await browser.close();await server.close();}
