import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { createHttpApp, startHttpServer } from './build/http.js';

const chrome = process.argv[2];
if (!chrome) throw Error('Pass the absolute Chrome executable path');
const gates = new Map();
const label = 'Tea <inventory> &copy;';
const app = createHttpApp({
    load(value, side, signal) {
        if (value !== label) return Promise.resolve(value + ' ' + side);
        return new Promise((resolve,reject) => {
            signal.addEventListener('abort', () => reject(signal.reason), { once:true });
            gates.set(side, () => resolve(value + ' ' + side));
        });
    }
});
const server = startHttpServer(app);
await once(server,'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ executablePath:chrome, chromiumSandbox:true });
const scripted = await browser.newContext({ viewport:{width:640,height:720} });
const noJS = await browser.newContext({ javaScriptEnabled:false, viewport:{width:640,height:720} });
for (const context of [scripted,noJS]) await context.route('**/*', route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
try {
    const page = await scripted.newPage();
    const cspErrors = [];
    page.on('console',message => {
        if (message.type()==='error' && /Content Security Policy|violates.*policy/i.test(message.text())) cspErrors.push(message.text());
    });
    const response = await page.goto(origin+'/progressive?label='+encodeURIComponent(label),{waitUntil:'commit'});
    assert.equal(response.status(),202);
    assert.match(response.headers()['content-security-policy'],/script-src 'nonce-[0-9a-f]+'/);
    await page.getByText('Waiting first',{exact:true}).waitFor();
    await page.getByText('Waiting second',{exact:true}).waitFor();
    assert.equal(await page.locator('h1').textContent(),label);
    assert.equal(await page.locator('inventory').count(),0);
    gates.get('second')();
    await page.getByText(label+' second',{exact:true}).waitFor();
    assert.equal(await page.getByText('Waiting first',{exact:true}).count(),1);
    gates.get('first')();
    await page.getByText(label+' first',{exact:true}).waitFor();
    await page.waitForLoadState('load');
    assert.equal(await page.locator('[data-lume-boundary]').count(),0);
    assert.deepEqual(cspErrors,[]);
    const cookies = (await scripted.cookies(origin)).map(({name,value,httpOnly,sameSite})=>({name,value,httpOnly,sameSite})).sort((a,b)=>a.name.localeCompare(b.name));
    assert.deepEqual(cookies,[
        {name:'preview',value:'demo',httpOnly:true,sameSite:'Lax'},
        {name:'view',value:'report',httpOnly:false,sameSite:'Lax'}
    ]);
    const resolved = await noJS.newPage();
    const staticResponse = await resolved.goto(origin+'/resolved');
    assert.equal(staticResponse.status(),202);
    assert.match(staticResponse.headers()['content-security-policy'],/script-src 'none'/);
    assert.equal(await resolved.locator('script').count(),0);
    assert.equal(await resolved.locator('#first').textContent(),'Workshop first');
    const second = await resolved.goto(origin+'/hono-jsx?label='+encodeURIComponent(label));
    assert.equal(second.status(),200);
    assert.equal(await resolved.locator('h1').textContent(),label);
    assert.equal(await resolved.locator('inventory').count(),0);
    console.log(JSON.stringify({node:process.version,browser:browser.version(),playwright:'1.64.1',
        progressiveCompletionOrder:['second','first'],cookies,cspErrors,noJsResolved:true,independentHonoJsx:true},null,2));
} finally {
    for (const release of gates.values()) release();
    await browser.close();
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
}
