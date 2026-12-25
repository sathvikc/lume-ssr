import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { htmlResponse, renderToString } from 'lume-ssr';
import { Dashboard, east, west } from './build/scoped.js';

const chrome = process.argv[2];
const captureDir = process.argv[3];
async function capture(page, name) {
    if (!captureDir) return;
    await mkdir(captureDir, { recursive: true });
    await writeFile(join(captureDir, name + '.png'), await page.locator('main').screenshot());
}
if (!chrome) throw Error('Pass an absolute Chrome executable path');
const gate = () => {
    let release;
    const promise = new Promise(resolve => { release = resolve; });
    return { promise, release };
};
const first = gate(), second = gate();
const data = { first: east, second: west };
const staticHTML = await renderToString(Dashboard, data);
const policy = "default-src 'none'; script-src 'none'; base-uri 'none'";
const server = createServer(async (req, res) => {
    const nonce = randomBytes(16).toString('hex');
    try {
        let response;
        if (req.url === '/progressive') {
            response = htmlResponse(Dashboard, {
                props: { first: first.promise, second: second.promise }, nonce,
                headers: { 'content-security-policy': "default-src 'none'; script-src 'nonce-" + nonce + "'; style-src 'unsafe-inline'; base-uri 'none'" }
            });
        } else if (req.url === '/resolved') {
            response = htmlResponse(Dashboard, { props: { first: Promise.resolve(east), second: Promise.resolve(west) },
                progressive: false, headers: { 'content-security-policy': policy } });
        } else {
            const html = req.url === '/duplicate' ? await renderToString(Dashboard, { ...data, duplicate: true }) : staticHTML;
            response = new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': policy } });
        }
        res.writeHead(response.status, Object.fromEntries(response.headers));
        for await (const chunk of response.body) res.write(chunk);
        res.end();
    } catch { res.destroy(); }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
const noJS = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 640, height: 720 }, deviceScaleFactor: 1 });
const js = await browser.newContext({ viewport: { width: 640, height: 720 }, deviceScaleFactor: 1 });
for (const context of [noJS, js]) await context.route('**/*', route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
const HTML = 'http://www.w3.org/1999/xhtml', SVG = 'http://www.w3.org/2000/svg';
async function details(page, section) {
    const svg = page.locator('#' + section + '-slot svg');
    const metadata = await svg.evaluate(node => {
        const ref = value => document.getElementById(value);
        const named = ref(node.getAttribute('aria-labelledby'));
        const described = ref(node.getAttribute('aria-describedby'));
        const bar = node.querySelector('rect[clip-path]');
        const filter = node.querySelector('rect[filter]');
        const use = node.querySelector('use');
        const url = value => value.slice(5,-1);
        const local = value => node.contains(ref(value));
        return {
            localName: node.localName, namespace: node.namespaceURI,
            viewBox: node.getAttribute('viewBox'), preserveAspectRatio: node.getAttribute('preserveAspectRatio'),
            names: ['linearGradient','clipPath','filter','feFlood','feComposite','use','foreignObject'].map(tag => {
                const child = node.querySelector(tag);
                return [child.localName, child.namespaceURI];
            }),
            htmlNamespace: node.querySelector('foreignObject div').namespaceURI,
            title: named.textContent, description: described.textContent,
            localRefs: [node.contains(named), node.contains(described), local(url(bar.getAttribute('fill'))),
                local(url(bar.getAttribute('clip-path'))), local(url(filter.getAttribute('filter'))), local(use.getAttribute('href').slice(1))],
            useWidth: use.getBBox().width,
            urls: [bar.getAttribute('fill'), bar.getAttribute('clip-path'), filter.getAttribute('filter'), use.getAttribute('href')]
        };
    });
    const png = PNG.sync.read(await svg.screenshot());
    assert.equal(png.width,160);
    assert([100,101].includes(png.height)); // Fractional page layout can round the screenshot clip.
    const pixel = (x, y) => [...png.data.subarray(4 * (y * png.width + x), 4 * (y * png.width + x) + 3)];
    return { ...metadata, pixels: [pixel(20,15),pixel(60,15),pixel(15,44),pixel(40,72)] };
}
const ids = page => page.locator('[id]').evaluateAll(nodes => {
    const keys = nodes.map(node => node.id);
    return { count: keys.length, duplicates: [...new Set(keys.filter((key,index) => keys.indexOf(key) !== index))].sort() };
});
const body = page => page.locator('main').evaluate(node => node.outerHTML);
const rgb = hex => [1,3,5].map(i => Number.parseInt(hex.slice(i,i+2),16));
const white = [255,255,255], dark = [34,34,34];
function verifyFixed(result, section, reading) {
    assert.equal(result.namespace, SVG);
    assert.equal(result.htmlNamespace, HTML);
    assert.equal(result.viewBox, '0 0 160 100');
    assert.equal(result.preserveAspectRatio, 'xMidYMid meet');
    assert(result.names.every(([, namespace]) => namespace === SVG));
    assert.deepEqual(result.localRefs, Array(6).fill(true));
    assert.equal(result.title, reading.title);
    assert.equal(result.description, 'Bar width: ' + reading.width);
    assert.equal(result.useWidth, reading.width);
    assert.deepEqual(result.pixels, [rgb(reading.fill), section === 'east' ? white : rgb(reading.fill),
        rgb(reading.filter),section === 'east' ? white : dark]);
}
try {
    assert.equal(await (await fetch(origin + '/resolved')).text(), staticHTML);
    const bad = await noJS.newPage();
    await bad.goto(origin + '/duplicate');
    const badIds = await ids(bad);
    const badEast = await details(bad,'east'), badWest = await details(bad,'west');
    assert.equal(badIds.duplicates.length,6);
    assert.deepEqual(badEast.localRefs,Array(6).fill(true));
    assert.deepEqual(badWest.localRefs,Array(6).fill(false));
    assert.equal(badWest.title, east.title);
    assert.equal(badWest.description, 'Bar width: ' + east.width);
    assert.equal(badWest.useWidth,east.width);
    assert.deepEqual(badWest.pixels,badEast.pixels);
    assert.equal(await bad.getByRole('img', { name: west.title, exact:true }).count(),0);
    await capture(bad,'scoped-duplicate');
    await bad.close();
    const fixed = await noJS.newPage();
    const response = await fixed.goto(origin + '/static');
    assert.match(response.headers()['content-security-policy'], /script-src 'none'/);
    const fixedIds = await ids(fixed);
    assert.deepEqual(fixedIds.duplicates,[]);
    const fixedEast = await details(fixed,'east'), fixedWest = await details(fixed,'west');
    verifyFixed(fixedEast,'east',east); verifyFixed(fixedWest,'west',west);
    assert.equal(await fixed.getByRole('img', { name: east.title, exact:true }).count(),1);
    assert.equal(await fixed.getByRole('img', { name: west.title, exact:true }).count(),1);
    await capture(fixed,'scoped-fixed');
    const fixedBody = await body(fixed);
    const resolved = await noJS.newPage();
    await resolved.goto(origin + '/resolved');
    assert.equal(await body(resolved),fixedBody);
    assert.deepEqual(await details(resolved,'east'),fixedEast);
    assert.deepEqual(await details(resolved,'west'),fixedWest);
    await resolved.close();
    const streamed = await js.newPage();
    await streamed.goto(origin + '/progressive', { waitUntil:'commit' });
    await streamed.getByText('Waiting for east',{exact:true}).waitFor();
    await streamed.getByText('Waiting for west',{exact:true}).waitFor();
    assert.equal(await streamed.locator('main svg').count(),0);
    second.release(west);
    await streamed.locator('#west-slot svg').waitFor();
    assert.equal(await streamed.locator('#east-slot svg').count(),0);
    assert.deepEqual(await details(streamed,'west'),fixedWest);
    assert.deepEqual((await ids(streamed)).duplicates,[]);
    first.release(east);
    await streamed.locator('#east-slot svg').waitFor();
    await streamed.waitForLoadState('load');
    assert.equal(await body(streamed),fixedBody);
    assert.deepEqual(await ids(streamed),fixedIds);
    assert.deepEqual(await details(streamed,'east'),fixedEast);
    assert.deepEqual(await details(streamed,'west'),fixedWest);
    console.log(JSON.stringify({ browser:browser.version(), node:process.version, playwright:'1.64.1',
        duplicate:{ids:badIds,east:badEast,west:badWest},
        fixed:{ids:fixedIds,east:fixedEast,west:fixedWest},
        resolvedExactBytes:true, progressiveCompletionOrder:['west','east'], finalDomAndPixelsEqual:true },null,2));
} finally {
    first.release(east); second.release(west);
    await browser.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
}
