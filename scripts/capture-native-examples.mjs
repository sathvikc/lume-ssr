// Capture real, installed local examples. No injected styles, DOM edits or
// page scripts; actions go through the browser's native controls.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [consumer, playwright, executablePath, tarball, output] = process.argv.slice(2).map(path => resolve(path));
if (!output) throw Error('Usage: capture-native-examples.mjs consumer playwright executable tarball output');
const { chromium } = await import(pathToFileURL(playwright));
const dialog = await import(pathToFileURL(join(consumer, 'dialog-review/server.mjs')));
const report = await import(pathToFileURL(join(consumer, 'srcdoc-report/server.mjs')));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const metadata = JSON.parse(await readFile(join(consumer, 'node_modules/lume-ssr/package.json')));
const manifest = {
    renderer: metadata.version,
    archiveSha256: sha256(await readFile(tarball)),
    baseCommit: '6171568b3bba2d8cd5b0ec6d54017f333ffd3b27',
    node: process.version,
    compiler: '5.9.3',
    playwright: '1.64.1',
    deviceScaleFactor: 1,
    sources: {},
    screenshots: []
};
assert.equal(manifest.renderer,'0.9.2');
assert.equal(manifest.archiveSha256,'8e3777b2408476c0ad8be5b8d7e534c26816260284fb1b4e07539fbaef8bf466');
for (const example of ['dialog-review','srcdoc-report']) {
    for (const file of ['view.tsx','server.mjs','view.js']) {
        const path = example + '/' + file;
        manifest.sources[path] = sha256(await readFile(join(consumer, path)));
    }
}
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath, chromiumSandbox: true });
manifest.browser = browser.version();
let app;
let context;
async function open(origin, viewport) {
    context = await browser.newContext({ javaScriptEnabled: false, viewport, deviceScaleFactor: 1 });
    const blocked = [];
    await context.route('**/*', route => {
        if (new URL(route.request().url()).origin === origin) return route.continue();
        blocked.push(route.request().url());
        return route.abort();
    });
    return { page: await context.newPage(), blocked };
}
async function capture(page, blocked, file, route, state, assertions) {
    assert.deepEqual(blocked,[]);
    const viewport = page.viewportSize();
    const bytes = await page.screenshot({ path: join(output,file) });
    manifest.screenshots.push({ file: 'images/' + file, route, viewport,
        javaScriptEnabled: false, state, assertions, bytes: bytes.length, sha256: sha256(bytes) });
}
try {
    app = await dialog.startServer();
    let { page, blocked } = await open(app.origin,{width:390,height:600});
    const response = await page.goto(app.origin + '/sync');
    assert.equal(response.status(),200);
    assert.equal(await page.locator('script').count(),0);
    await page.locator('#open').focus();
    await page.keyboard.press('Enter');
    const modal = page.getByRole('dialog',{name:'Review supply request'});
    await modal.waitFor();
    assert.equal(await modal.evaluate(el => el.matches(':modal')),true);
    assert.equal(await page.evaluate(() => document.activeElement.id),'quantity');
    const cdp = await context.newCDPSession(page);
    const ax = await cdp.send('Accessibility.getFullAXTree');
    const named = ax.nodes.find(node => node.role?.value === 'dialog' && node.name?.value === 'Review supply request');
    assert.ok(named);
    assert.equal(named.properties.find(prop => prop.name === 'modal').value.value,true);
    await page.locator('#quantity').fill('3');
    await page.locator('#delivery').selectOption('ship');
    await page.locator('#notify').setChecked(false);
    await page.locator('#note').fill('Deliver before noon.');
    await page.locator('#confirm').focus();
    assert.equal(await page.evaluate(() => document.activeElement.id),'confirm');
    assert.equal(app.submissions.length,0);
    await capture(page,blocked,'dialog-review-open.png','/sync','Native modal opened by Enter, edited quantity/delivery/note and confirmation focused.',{
        nativeModal:true, accessibleName:'Review supply request', modalAX:true, appRequests: app.submissions.length,
        quantity:'3', delivery:'ship', notify:false, note:'Deliver before noon.', focused:'confirm'
    });
    await Promise.all([page.waitForURL('**/receipt'),page.keyboard.press('Enter')]);
    const receipt = page.getByRole('heading',{name:'Request preview — nothing saved'});
    await receipt.waitFor();
    assert.equal(app.submissions.length,1);
    assert.equal(app.submissions[0].method,'POST');
    assert.equal(app.submissions[0].valid,true);
    assert.equal(await page.locator('[data-field="quantity"]').textContent(),'3');
    assert.equal(await page.locator('[data-field="note"]').textContent(),'Deliver before noon.');
    assert.equal(await page.locator('script').count(),0);
    assert.deepEqual(app.submissions[0].entries,[
        ['item','Tea & <coffee>'],['quantity','3'],['delivery','ship'],['note','Deliver before noon.'],['intent','confirm']
    ]);
    await page.setViewportSize({width:390,height:380});
    await capture(page,blocked,'dialog-review-receipt.png','/receipt','Actual native POST returned the escaped request preview; nothing saved.',{
        posts:app.submissions.length, valid: true, fields:app.submissions[0].entries, scripts:0
    });
    await context.close(); context = null;
    await app.close(); app = null;

    app = await report.startServer();
    ({page,blocked} = await open(app.origin,{width:680,height:350}));
    const adversarial = await fetch(app.origin + '/sync');
    const adversarialBody = Buffer.from(await adversarial.arrayBuffer());
    assert.equal(sha256(adversarialBody),'57385820bf20842aa151ca1fd65b8f10fa8cef3f7e455acae34573456e9e5a5c');
    manifest.control = { route:'/sync', bytes:adversarialBody.length, sha256:sha256(adversarialBody) };
    const previewResponse = await page.goto(app.origin + '/preview');
    assert.equal(previewResponse.status(),200);
    const frame = page.frameLocator('#preview');
    await frame.locator('#label').waitFor();
    const frameChecks = await frame.locator('main').evaluate(root => ({
        label:root.querySelector('#label').textContent,
        title:root.querySelector('#label').getAttribute('title'),
        count:root.querySelector('td').textContent,
        svgNamespace:root.querySelector('svg').namespaceURI,
        barWidth:root.querySelector('#bar').getBBox().width,
        unexpected:root.querySelectorAll('#unexpected').length,
        scripts:root.ownerDocument.scripts.length
    }));
    assert.deepEqual(frameChecks,{label:report.previewLabel,title:report.previewLabel,count:'8',svgNamespace:'http://www.w3.org/2000/svg',
        barWidth:80,unexpected:0,scripts:0});
    const iframe = await page.locator('#preview').evaluate(el => ({
        title:el.title,sandbox:el.getAttribute('sandbox'),parentCanAccessDocument:el.contentDocument!==null
    }));
    assert.deepEqual(iframe,{title:report.previewLabel,sandbox:'',parentCanAccessDocument:false});
    assert.equal(await page.locator('script').count(),0);
    await capture(page,blocked,'srcdoc-report.png','/preview','Nested HTML/SVG report with short fictional data and literal angle brackets.',{
        ...frameChecks,...iframe,outerScripts:0
    });
    await context.close(); context = null;
    await app.close(); app = null;
} finally {
    await context?.close(); await app?.close(); await browser.close();
}
await writeFile(join(output,'../native-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify(manifest,null,2));
