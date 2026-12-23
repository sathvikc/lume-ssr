import assert from 'node:assert/strict';
import { chromium, firefox } from 'playwright';
import { startDemo } from './server.mjs';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const demo=await startDemo();const origin=demo.origin;
const packSHA256=createHash('sha256').update(await readFile('lume-ssr-0.1.0-alpha.10.tgz')).digest('hex');
const results={node:process.version,packSHA256,browsers:{},authority:{}};
const waitStatus=(page,message='Cart up to date.')=>page.waitForFunction(value=>document.querySelector('#cart-status').textContent===value,message);
const rows=page=>page.locator('#cart-results li').allTextContents();
const a=['Tea & coffee <seasonal> × 2','Protective gloves × 1','<img src=x onerror=alert(1)> × 1'];
const b=['Cleaning paper × 3','Filter <fine> × 1'];
async function search(page,q){await page.locator('#q').fill(q);await page.locator('#q').press('Enter');}
try{
 const shells=await Promise.all(['demo_cart=a','demo_cart=b',''].map(cookie=>fetch(origin+'/?mode=__proto__',{headers:{cookie}})));
 const bodies=await Promise.all(shells.map(r=>r.text()));assert.equal(bodies[0],bodies[1]);assert.equal(bodies[1],bodies[2]);assert(!bodies[0].includes('Protective gloves'));assert.match(shells[0].headers.get('cache-control'),/public/);
 for(const path of ['/api/cart','/fragment/cart','/cart']){
   const miss=await fetch(origin+path,{headers:{cookie:'demo_cart=a; demo_cart=b'}});assert.equal(miss.status,401);assert.match(miss.headers.get('cache-control'),/private, no-store/);
   const head=await fetch(origin+path,{method:'HEAD',headers:{cookie:'demo_cart=b'}});assert.equal(head.status,200);assert.equal(await head.text(),'');assert.match(head.headers.get('cache-control'),/private, no-store/);assert.equal(head.headers.get('vary'),'Cookie');
 }
 results.authority={cookieIndependentFallbackMode:true,threePrivateHeadAndDuplicateRejected:true};
 for(const engine of (process.env.ADOPTION_BROWSERS||'chromium,firefox').split(',')){
  const executablePath=engine==='chromium'?process.env.ADOPTION_CHROMIUM_PATH:undefined;
  const browser=await (engine==='chromium'?chromium:firefox).launch({headless:true,...(executablePath?{executablePath,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']}: {})});
  const result=results.browsers[engine]={version:browser.version()};
  try{
   const ctx=await browser.newContext();await ctx.addCookies([{name:'demo_cart',value:'a',url:origin}]);const page=await ctx.newPage();
   await page.addInitScript(()=>{const real=window.fetch;window.fetch=(input,init={})=>{const {signal,...rest}=init;return real(input,rest)};});
   await page.goto(origin);await page.locator('#cart-trigger').press('Enter');await waitStatus(page);assert.deepEqual(await rows(page),a);
   let slow=page.waitForRequest(r=>r.url().includes('q=slow'));await search(page,'slow');await slow;await search(page,'tea');await waitStatus(page);await page.waitForTimeout(750);assert.deepEqual(await rows(page),[a[0]]);
   result.ignoredAbortLatestWins=true;
   await search(page,'');await waitStatus(page);assert.deepEqual(await rows(page),a);
   await page.route('**/api/cart?*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({query:'x',items:[{id:'bad',name:{html:'<img src=x>'},quantity:1}]})}));
   await search(page,'bad');await waitStatus(page,'Could not load cart. Retry or view the full cart page.');assert.deepEqual(await rows(page),a);assert.equal(await page.locator('#cart-results img').count(),0);await page.unroute('**/api/cart?*');
   result.malformedJsonRejected=true;
   await search(page,'');await waitStatus(page);assert.deepEqual(await rows(page),a);
   // Session changes in a separate context/tab and a programmatic rapid disclosure transition.
   await ctx.addCookies([{name:'demo_cart',value:'b',url:origin}]);
   const immediate=await page.evaluate(async()=>{const disclosure=document.querySelector('#cart');const contents=()=>Array.from(document.querySelectorAll('#cart-results li'),n=>n.textContent);disclosure.open=false;disclosure.open=true;const sameTask=contents();await Promise.resolve();return {sameTask,afterMutationCheckpoint:contents()};});
   assert.equal(immediate.afterMutationCheckpoint.length,0);
   await waitStatus(page);await page.waitForFunction(()=>document.querySelector('#cart-results').textContent.includes('Cleaning paper'));assert.deepEqual(await rows(page),b);
   result.rapidCloseReopen=immediate;result.eventualNewAuthority=true;
   // Synthetic pagehide/pageshow: lifecycle handler proof only, not real BFCache.
   const hiddenStart=demo.events.length;
   const hidden=await page.evaluate(async()=>{const disclosure=document.querySelector('#cart');disclosure.open=false;disclosure.open=true;window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));await Promise.resolve();return document.querySelectorAll('#cart-results li').length;});
   assert.equal(hidden,0);await page.waitForTimeout(150);assert.equal(demo.events.slice(hiddenStart).filter(e=>e.kind==='request').length,0);result.suspendedMutationStartsNoData=true;await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));await waitStatus(page);assert.deepEqual(await rows(page),b);result.syntheticLifecycle=true;
   await ctx.close();
   const failed=await browser.newContext();await failed.addCookies([{name:'demo_cart',value:'a',url:origin}]);const fallback=await failed.newPage();
   await fallback.route('**/assets/lume.mjs',route=>route.abort());await fallback.goto(origin);await fallback.locator('#cart-trigger').press('Enter');await waitStatus(fallback,'Enhancement unavailable. Use the full cart page.');
   await search(fallback,'gloves');await fallback.waitForURL('**/cart?**');assert.deepEqual(await rows(fallback),[a[1]]);result.failedImportNativeFallback=true;await failed.close();
  }finally{await browser.close();}
 }
 console.log(JSON.stringify(results,null,2));
}finally{await demo.close();}

