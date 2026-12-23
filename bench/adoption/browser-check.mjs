import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { h } from 'lume-ssr';
import { jsxToString } from 'jsx-async-runtime';
import { CartResults as JarResults } from './build/jar/view.js';
import { chromium, firefox } from 'playwright';
import { startDemo } from './server.mjs';

// In the isolated comparison consumer, serve exact installed ESM files.
const own = path => new URL(path, import.meta.url);
const require = createRequire(import.meta.url);
const jarRoot = new URL('./', pathToFileURL(require.resolve('jsx-async-runtime/jsx-runtime')));
const assets = {
    'jar.mjs': own('jar.mjs'), 'jar-view.js': own('build/jar/view.js'),
    'htmx.mjs': own('htmx.mjs'),
    'vendor/htmx.esm.js': pathToFileURL(require.resolve('htmx.org/dist/htmx.esm.js'))
};
async function collect(dir, prefix = '') {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const path = prefix + entry.name;
        if (entry.isDirectory()) await collect(new URL(entry.name + '/', dir), path + '/');
        else if (path.endsWith('.js')) assets['jar/' + path] = new URL(entry.name, dir);
    }
}
await collect(jarRoot);
const server = await startDemo({
    variants: {
        jar: { module: 'jar', render: data => jsxToString(JarResults(data)) },
        htmx: { module: 'htmx', head: h('meta', { name: 'htmx-config',
            content: JSON.stringify({ includeIndicatorStyles: false, allowEval: false, allowScriptTags: false,
                selfRequestsOnly: true, defaultSettleDelay: 0 }) }) }
    }, assets, imports: {
        'jsx-async-runtime': '/assets/jar/index.js', 'jsx-async-runtime/jsx-runtime': '/assets/jar/jsx-runtime.js',
        'htmx.org': '/assets/vendor/htmx.esm.js'
    }
});
const origin=server.origin;
const modes=['lume','json','fragment','jar','htmx'];
const meta=JSON.parse(await readFile(new URL('../package.json',pathToFileURL(require.resolve('lume-ssr/jsx-runtime'))),'utf8'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const pack=await readFile('lume-ssr-'+meta.version+'.tgz');
const out={node:process.version,baseline:'ada362bd1fa54a833d03319b54811627f8b2d1e7',packageVersion:meta.version,packSHA256:sha(pack),
    peers:{'jsx-async-runtime':'4.0.1','htmx.org':'2.0.11'},browsers:{},authority:{}};
const authority=async()=>{
    const [a,b,c]=await Promise.all(['demo_cart=a','demo_cart=b',''].map(cookie=>fetch(origin+'/',{headers:{cookie}})));
    const text=await a.text(); assert.equal(text,await b.text()); assert.equal(text,await c.text());
    assert.match(a.headers.get('cache-control'),/public/); assert.equal(a.headers.get('set-cookie'),null);
    assert.doesNotMatch(text,/Protective gloves|Cleaning paper|Tea &amp;/);
    for(const path of ['/api/cart','/fragment/cart','/cart']){
        const [x,y,z,d]=await Promise.all(['demo_cart=a','demo_cart=b','','demo_cart=a; demo_cart=b'].map(cookie=>fetch(origin+path,{headers:{cookie}})));
        assert.equal(x.status,200);assert.equal(y.status,200);assert.equal(z.status,401);assert.equal(d.status,401);
        assert.match(x.headers.get('cache-control'),/private, no-store/);assert.equal(x.headers.get('vary'),'Cookie');
        const ax=await x.text(),by=await y.text();
        assert.match(ax,/Protective gloves/);assert.doesNotMatch(ax,/Cleaning paper/);
        assert.match(by,/Cleaning paper/);assert.doesNotMatch(by,/Protective gloves/);
    }
    assert.doesNotMatch(await (await fetch(origin+'/static')).text(),/<script/);
    return {shellIdentical:true,privateEndpoints:3,unknownAndDuplicateRejected:true,staticNoScripts:true};
};
const previous=start=>server.events.slice(start);
const requests=start=>previous(start).filter(e=>e.kind==='request');
async function counters(page){
    return page.evaluate(()=>{
        const resources=performance.getEntriesByType('resource');
        const data=resources.filter(e=>['/api/cart','/fragment/cart'].includes(new URL(e.name).pathname))
            .map(e=>({path:new URL(e.name).pathname,encoded:e.encodedBodySize,decoded:e.decodedBodySize,transfer:e.transferSize}));
        const entries=resources.filter(e=>new URL(e.name).pathname.startsWith('/assets/'))
            .map(e=>({path:new URL(e.name).pathname,encoded:e.encodedBodySize,decoded:e.decodedBodySize,transfer:e.transferSize}));
        return {entries,data,totals:entries.reduce((a,e)=>({count:a.count+1,encoded:a.encoded+e.encoded,decoded:a.decoded+e.decoded,transfer:a.transfer+e.transfer}),{count:0,encoded:0,decoded:0,transfer:0})};
    });
}
const expected={all:['Tea & coffee <seasonal> × 2','Protective gloves × 1','<img src=x onerror=alert(1)> × 1'],
    tea:['Tea & coffee <seasonal> × 2'],gloves:['Protective gloves × 1'],b:['Cleaning paper × 3','Filter <fine> × 1'],empty:[]};
async function status(page,message='Cart up to date.'){
    await page.waitForFunction(value=>document.querySelector('#cart-status').textContent===value,message,{timeout:10000});
}
async function rows(page,names){
    assert.deepEqual(await page.locator('#cart-results li').allTextContents(),names);
    assert.equal(await page.locator('#cart-results img').count(),0);
}
async function search(page,query){
    await page.locator('#q').fill(query); await page.locator('#q').press('Enter');
}
async function newPage(browser,javaScriptEnabled=true){
    const context=await browser.newContext({javaScriptEnabled});
    await context.addCookies([{name:'demo_cart',value:'a',url:origin}]);
    const page=await context.newPage();
    await page.addInitScript(()=>{window.violations=[];window.addEventListener('securitypolicyviolation',e=>window.violations.push(e.violatedDirective+':'+e.blockedURI));});
    const errors=[],dialogs=[];
    page.on('pageerror',e=>errors.push(String(e)));page.on('dialog',d=>{dialogs.push(d.message());d.dismiss();});
    return {context,page,errors,dialogs};
}
const elapsed=t=>+(performance.now()-t).toFixed(1);
async function scenario(browser,mode){
    const {context,page,errors,dialogs}=await newPage(browser);
    try {
        const begin=server.events.length;
        await page.goto(origin+'/?mode='+mode);await page.waitForLoadState('networkidle');
        const initial=await counters(page);
        assert.equal(requests(begin).length,0);
        assert.deepEqual(initial.entries.map(e=>e.path),['/assets/loader.mjs']);
        assert.match(await page.locator('#cart-results').textContent(),/View the cart/);
        let t=performance.now();
        await page.locator('#cart-trigger').press('Enter');await status(page);await rows(page,expected.all);
        const coldOpenMs=elapsed(t),cold=await counters(page);
        assert.equal(await page.evaluate(()=>document.activeElement.id),'cart-trigger');
        assert.equal(await page.locator('#cart-results li').first().getAttribute('data-item'),'tea"&');
        let sharedModuleSHA256=null;
        if(mode==='lume'||mode==='jar'){
            sharedModuleSHA256=sha(await readFile('build/'+mode+'/view.js'));
            assert.equal(sha(await (await page.request.get(origin+'/assets/'+mode+'-view.js')).body()),sharedModuleSHA256);
        }
        const fragment=await (await page.request.get(origin+'/fragment/cart?mode='+mode)).text();
        assert.ok(await page.evaluate(html=>{
            const holder=document.createElement('div');holder.innerHTML=html;
            return holder.innerHTML===document.querySelector('#cart-results').innerHTML;
        },fragment));
        t=performance.now();await search(page,'gloves');await status(page);await rows(page,expected.gloves);
        const filterMs=elapsed(t),afterFilter=await counters(page);
        assert.equal(await page.evaluate(()=>document.activeElement.id),'q');
        // Native toggle events may coalesce a rapid programmatic close/open. Simulate an identity
        // change, clear the old preview by the mutation-observer checkpoint, and revalidate.
        await search(page,'');await status(page);await rows(page,expected.all);
        for(const [session,next] of [['b',expected.b],['a',expected.all]]){
            await context.addCookies([{name:'demo_cart',value:session,url:origin}]);
            assert.equal(await page.evaluate(async()=>{
                const disclosure=document.querySelector('#cart');
                disclosure.open=false;disclosure.open=true;
                await Promise.resolve();
                return document.querySelectorAll('#cart-results li').length;
            }),0);
            await status(page);await rows(page,next);
        }
        const rapidCloseReopen=true;
        const slow=page.waitForRequest(r=>r.url().includes('q=slow'));
        await search(page,'slow');await slow;await search(page,'tea');await status(page);await rows(page,expected.tea);
        await page.waitForTimeout(750);await rows(page,expected.tea);
        await search(page,'fail');await status(page,'Could not load cart. Retry or view the full cart page.');await rows(page,expected.tea);
        await search(page,'gloves');await status(page);await rows(page,expected.gloves);
        const startClose=server.events.length;
        const slower=page.waitForRequest(r=>r.url().includes('q=slow'));
        await search(page,'slow');await slower;await page.locator('#cart-trigger').press('Space');
        await page.waitForFunction(()=>!document.querySelector('#cart').open);
        await page.waitForTimeout(750);await rows(page,expected.empty);
        assert.match(await page.locator('#cart-results').textContent(),/View the cart/);
        assert.equal(await page.locator('#cart-results').getAttribute('aria-busy'),null);
        const closeEvents=previous(startClose).filter(e=>e.query==='slow').map(e=>e.kind);
        const reopen=server.events.length;
        await page.locator('#cart-trigger').press('Enter');await status(page);await rows(page,expected.empty);
        assert.ok(requests(reopen).length>=1);
        await search(page,'gloves');await status(page);await rows(page,expected.gloves);
        await context.clearCookies();
        await search(page,'gloves');await status(page,'Could not load cart. Retry or view the full cart page.');
        await rows(page,expected.empty);
        assert.match(await page.locator('#cart-results').textContent(),/View the cart/);
        await context.addCookies([{name:'demo_cart',value:'a',url:origin}]);
        assert.deepEqual(errors,[]);assert.deepEqual(dialogs,[]);assert.deepEqual(await page.evaluate(()=>window.violations),[]);
        const warmStart=server.events.length;
        await page.goto(origin+'/?mode='+mode+'&again=1');await page.waitForLoadState('networkidle');
        assert.equal(requests(warmStart).length,0);
        const warmInitial=await counters(page);t=performance.now();
        await page.locator('#cart-trigger').press('Enter');await status(page);await rows(page,expected.all);
        const warmOpenMs=elapsed(t),warm=await counters(page);
        assert.ok(requests(warmStart).length>=1);assert.deepEqual(errors,[]);assert.deepEqual(dialogs,[]);
        assert.deepEqual(await page.evaluate(()=>window.violations),[]);
        return {initial,cold,afterFilter,warmInitial,warm,sharedModuleSHA256,coldOpenMs,filterMs,warmOpenMs,closeEvents,
            warmNetworkAssetRequests:previous(warmStart).filter(e=>e.kind==='asset').length,rapidCloseReopen,passed:true};
    }finally{await context.close();}
}
async function noJs(browser){
    const {context,page}=await newPage(browser,false);
    try{
        const start=server.events.length;
        await page.goto(origin+'/?mode=lume');await page.locator('#cart-trigger').press('Enter');
        assert.match(await page.locator('#cart-results').textContent(),/View the cart/);
        assert.equal(requests(start).length,0);await search(page,'gloves');await page.waitForURL('**/cart?**');
        await rows(page,expected.gloves);assert.equal(requests(start).length,0);return true;
    }finally{await context.close();}
}
async function closeBeforeImport(browser){
    const {context,page}=await newPage(browser);
    try{
        let release;const gate=new Promise(resolve=>{release=resolve;});
        await page.route('**/assets/lume.mjs',async route=>{await gate;await route.continue();});
        await page.goto(origin+'/?mode=lume');const start=server.events.length;
        const requested=page.waitForRequest(r=>r.url().endsWith('/assets/lume.mjs'));
        await page.locator('#cart-trigger').press('Enter');await requested;await page.locator('#cart-trigger').press('Space');
        await page.waitForFunction(()=>!document.querySelector('#cart').open);release();await page.waitForLoadState('networkidle');
        assert.equal(requests(start).length,0);
        await page.locator('#cart-trigger').press('Enter');await status(page);await rows(page,expected.all);
        assert.ok(requests(start).length>=1);return true;
    }finally{await context.close();}
}
try{
    out.authority=await authority();
    for(const engine of (process.env.ADOPTION_BROWSERS||'chromium,firefox').split(',')){
        const executablePath=engine==='chromium'?process.env.ADOPTION_CHROMIUM_PATH:undefined;
        const browser=await (engine==='chromium'?chromium:firefox).launch({headless:true,
            ...(executablePath?{executablePath,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']}: {})});
        try{
            const result=out.browsers[engine]={version:browser.version(),noJs:await noJs(browser),
                closeBeforeImport:await closeBeforeImport(browser),modes:{}};
            for(const mode of modes){
                console.log('CHECK',engine,mode);
                result.modes[mode]=await scenario(browser,mode);
                console.log('PASS',engine,mode,result.modes[mode].cold.totals);
            }
        }finally{await browser.close();}
    }
    await writeFile('result.json',JSON.stringify(out,null,2)+'\n');
}finally{await server.close();}
