import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { startServer } from './server.mjs';
import { items } from './fixture.mjs';
import { CartBody } from './dist/cart.js';
import { renderToString } from 'lume-ssr/render';

// Optional: reuse a directory where the pinned browser tooling is installed.
const require = createRequire(import.meta.url);
const toolPath = process.env.CART_TOOLING_DIR;
const toolRequire = toolPath ? createRequire(resolve(toolPath, 'package.json')) : require;
const { chromium, firefox } = toolRequire('playwright');

const server = await startServer();
const { origin } = server;
const results = [];
async function checked(name, fn) {
  const value = await fn();
  results.push({name, status:'PASS', ...value});
  console.log('PASS', name);
}
const expected = await renderToString(CartBody, {items});
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
let browser;
try {
  for (const type of (process.env.CART_BROWSERS || 'chromium,firefox').split(',')) {
    const chromiumPath = process.env.CART_CHROMIUM_PATH;
    const launcher = type === 'chromium' ? chromium : firefox;
    browser = await launcher.launch({headless:true,
      ...(type === 'chromium' && chromiumPath ? {
        executablePath: chromiumPath, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
      } : {})
    });
    console.log(type, browser.version());
    let ctx, page;
    const makePage = async (options={}) => {
      await ctx?.close();
      ctx = await browser.newContext(options);
      page = await ctx.newPage();
      await page.addInitScript(() => {
        window.cspViolations = [];
        window.addEventListener('securitypolicyviolation', event =>
          window.cspViolations.push({directive:event.violatedDirective, blocked:event.blockedURI}));
      });
      const errors=[]; const dialogs=[];
      page.on('pageerror', e => errors.push(String(e)));
      page.on('dialog', d => { dialogs.push(d.message()); d.dismiss(); });
      return {
        p:page,
        async ensureClean() {
          assert.deepEqual(errors, []);
          assert.deepEqual(dialogs, []);
          assert.deepEqual(await page.evaluate(() => window.cspViolations), []);
        }
      };
    };
    const waitForStatus = async text => {
      await page.waitForFunction(wanted => document.querySelector('#cart-status').textContent === wanted, text);
    };
    const ensureCart = async () => {
      const text = await page.locator('#cart-body li').allTextContents();
      assert.deepEqual(text, items.map(item => item.name + ' × ' + item.quantity));
      assert.equal(await page.locator('#cart-body img').count(), 0);
      const dom = await page.evaluate(html => {
        const holder = document.createElement('div');
        holder.innerHTML = html;
        return [document.querySelector('#cart-body').innerHTML, holder.innerHTML];
      }, expected);
      assert.equal(dom[0], dom[1], 'same server and browser rendered DOM');
      assert.equal(await page.locator('#cart-body li').first().getAttribute('data-item'), items[0].id);
      assert.equal(await page.locator('#cart-body').getAttribute('aria-busy'), null);
    };

    await checked(type + ' static no browser JavaScript', async () => {
      const {p, ensureClean} = await makePage();
      const start = server.requests.length;
      await p.goto(origin + '/static');
      assert.equal(await p.locator('script').count(), 0);
      assert.match(await p.locator('#cart-body').textContent(), /Your cart is empty/);
      assert.equal(server.requests.slice(start).filter(r=>r.path.endsWith('.js')).length, 0);
      await ensureClean();
      return {browser:browser.version(), scriptRequests:0};
    });

    await checked(type + ' JavaScript disabled native fallback + cart navigation', async () => {
      const {p} = await makePage({javaScriptEnabled:false});
      const start = server.requests.length;
      await p.goto(origin + '/demo');
      assert.match(await p.locator('#cart-body').textContent(), /Your cart is empty/);
      assert.equal(await p.locator('#cart-refresh').isVisible(), false);
      await p.locator('#cart-trigger').press('Enter');
      assert.equal(await p.locator('details').getAttribute('open'), null);
      await p.locator('#cart-trigger').press('Space');
      assert.notEqual(await p.locator('details').getAttribute('open'), null);
      assert.equal(server.requests.slice(start).filter(r=>r.path === '/api/cart').length,0);
      await p.locator('#full-cart').click();
      await p.waitForURL(origin + '/cart');
      assert.deepEqual(await p.locator('#cart-body li').allTextContents(), items.map(item=>item.name+' × '+item.quantity));
      return {browser:browser.version(), apiRequestsBeforeNavigation:0};
    });

    await checked(type + ' packed same TSX server/browser, delayed JSON, core CSP, focus & escaping', async () => {
      const {p,ensureClean} = await makePage();
      const assetRequests = [];
      p.on('response', async r=> {
        if(r.url().endsWith('.js')) { assetRequests.push(new URL(r.url()).pathname); }
      });
      await p.goto(origin + '/demo', {waitUntil:'domcontentloaded'});
      assert.match(await p.locator('#cart-body').textContent(), /Your cart is empty/);
      await p.locator('#cart-trigger').focus();
      await waitForStatus('Cart up to date.');
      await ensureCart();
      assert.equal(await p.evaluate(() => document.activeElement.id), 'cart-trigger');
      await ensureClean();
      const entries = await p.evaluate(() => performance.getEntriesByType('resource').filter(e=>e.name.endsWith('.js')).map(e=>({
        path:new URL(e.name).pathname, encodedBodySize:e.encodedBodySize, decodedBodySize:e.decodedBodySize,
        transferSize:e.transferSize
      })).sort((a,b)=>a.path.localeCompare(b.path)));
      const sharedResponse = await p.request.get(origin+'/cart.js');
      const sharedHash = hash(await sharedResponse.body());
      assert.equal(sharedHash, hash(await readFile(new URL('./dist/cart.js', import.meta.url))));
      const serverExpected = await p.request.get(origin+'/expected');
      assert.equal(await serverExpected.text(), expected);
      return {
        browser:browser.version(), moduleResponseCount:assetRequests.length,
        sharedCompiledModuleSHA256:sharedHash,
        resourceTiming:entries,
        totals:entries.reduce((acc,e)=>({encodedBodySize:acc.encodedBodySize+e.encodedBodySize,
          decodedBodySize:acc.decodedBodySize+e.decodedBodySize, transferSize:acc.transferSize+e.transferSize}),
          {encodedBodySize:0,decodedBodySize:0,transferSize:0})
      };
    });

    await checked(type + ' failed fetch retains fallback; retry populates, preserves refresh-focus', async () => {
      const {p,ensureClean}=await makePage();
      await p.goto(origin+'/demo?scenario=failure');
      await waitForStatus('Could not load cart. Retry or use the full cart page.');
      assert.match(await p.locator('#cart-body').textContent(), /Your cart is empty/);
      assert.equal(await p.locator('#cart-body').getAttribute('aria-busy'),null);
      await p.locator('#cart-refresh').click();
      await waitForStatus('Cart up to date.');
      await ensureCart();
      assert.equal(await p.evaluate(()=>document.activeElement.id),'cart-refresh');
      await ensureClean();
      return {browser:browser.version()};
    });

    await checked(type + ' malformed response rejected without updating DOM', async () => {
      const {p,ensureClean}=await makePage();
      await p.goto(origin+'/demo?scenario=malformed');
      await waitForStatus('Could not load cart. Retry or use the full cart page.');
      assert.match(await p.locator('#cart-body').textContent(), /Your cart is empty/);
      await p.locator('#cart-refresh').click();
      await waitForStatus('Cart up to date.');
      await ensureCart();
      await ensureClean();
      return {browser:browser.version()};
    });

    await checked(type + ' overlapping request abort/latest-wins', async () => {
      const {p,ensureClean}=await makePage();
      const firstRequest=p.waitForRequest(r=>r.url().includes('/api/cart?scenario=race&attempt=1'));
      await p.goto(origin+'/demo?scenario=race', {waitUntil:'domcontentloaded'});
      await firstRequest;
      await p.locator('#cart-refresh').click();
      await waitForStatus('Cart up to date.');
      await ensureCart();
      // Wait past the deliberately slower first response deadline.
      await p.waitForTimeout(1000);
      await ensureCart();
      await p.locator('#cart-refresh').click();
      await waitForStatus('Cart up to date.');
      await ensureCart();
      await ensureClean();
      return {browser:browser.version()};
    });

    await checked(type + ' stale result ignored even when cancellation unavailable', async () => {
      const {p,ensureClean}=await makePage();
      // Synthetic-only fault injection: keep the first fetch active despite
      // the application's AbortController; exercise the sequence guard.
      await p.addInitScript(() => {
        const original=window.fetch.bind(window);
        window.fetch=(url, init) => typeof url === 'string' && url.startsWith('/api/cart?')
          ? original(url, {...init, signal:undefined})
          : original(url, init);
      });
      const firstRequest=p.waitForRequest(r=>r.url().includes('/api/cart?scenario=race&attempt=1'));
      const staleResponse=p.waitForResponse(r=>r.url().includes('/api/cart?scenario=race&attempt=1'));
      await p.goto(origin+'/demo?scenario=race',{waitUntil:'domcontentloaded'});
      await firstRequest;
      await p.locator('#cart-refresh').click();
      await waitForStatus('Cart up to date.');
      await ensureCart();
      assert.match(await (await staleResponse).text(), /Stale response/);
      await p.waitForTimeout(150);
      await ensureCart();
      await ensureClean();
      return {browser:browser.version(), intentionallyUncancelled:true};
    });
    
    await checked(type + ' optional bundled enhancement: same rendered DOM and one script', async () => {
      const {p,ensureClean}=await makePage();
      await p.goto(origin+'/bundled',{waitUntil:'domcontentloaded'});
      assert.match(await p.locator('#cart-body').textContent(), /Your cart is empty/);
      await p.locator('#cart-trigger').focus();
      await waitForStatus('Cart up to date.');
      await ensureCart();
      assert.equal(await p.evaluate(()=>document.activeElement.id),'cart-trigger');
      await ensureClean();
      const entries=await p.evaluate(()=>performance.getEntriesByType('resource').filter(e=>e.name.endsWith('.js')).map(e=>({
        path:new URL(e.name).pathname, encodedBodySize:e.encodedBodySize,
        decodedBodySize:e.decodedBodySize, transferSize:e.transferSize
      })));
      assert.equal(entries.length,1);
      return {browser:browser.version(), resourceTiming:entries};
    });

    await ctx?.close();
    await browser.close();
    browser = null;
  }
  const out={baseline:'ada362bd1fa54a833d03319b54811627f8b2d1e7', package:'0.1.0-alpha.9',
    node:process.version, results, uniqueAssets:server.sizes()};
  await writeFile(new URL('./result.json', import.meta.url), JSON.stringify(out,null,2)+'\n');
  console.log(JSON.stringify(out,null,2));
} finally {
  await browser?.close();
  await server.close();
}
