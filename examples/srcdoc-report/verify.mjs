import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { head, tail, innerDocument } from './server.mjs';
import { label } from './view.js';
const [tools, playwright, executablePath, serverNode = process.execPath] = process.argv.slice(2);
const require = createRequire(join(tools, 'package.json'));
const ts = require('typescript59');
const { h: peerH } = await import(pathToFileURL(require.resolve('preact')));
const { renderToString: peerRender } = await import(pathToFileURL(join(tools, 'node_modules/preact-render-to-string/dist/index.mjs')));
const { chromium } = await import(pathToFileURL(playwright));
const source = await readFile(new URL('view.tsx', import.meta.url), 'utf8');
const peerFile = join(tools, 'srcdoc-report-peer.mjs');
await writeFile(peerFile, ts.transpileModule(source, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX,
    jsxImportSource: 'preact'
} }).outputText);
const peer = await import(pathToFileURL(peerFile));
await unlink(peerFile);

// Independent manually written native structure and separate layer encoders.
const text = label.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const attr = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
const innerHead = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Stock report</title>
  </head>
  <body>
    `;
const innerTail = '\n    \n  </body>\n</html>';
const nativeInner = innerHead + '<main id="report"><h1 id="label" title="' + attr(label) + '">' + text +
    '</h1><svg role="img" aria-labelledby="chart-title" viewBox="0 0 150 48" width="150" height="48"><title id="chart-title">' +
    text + ': 8 items</title><rect id="bar" x="0" y="0" width="80" height="20" fill="teal"></rect><text id="chart-label" x="0" y="40">' +
    text + '</text></svg><table><caption>Stock</caption><tbody><tr><th scope="row">' + text +
    '</th><td>8</td></tr></tbody></table></main>' + innerTail;
const native = head + '<iframe id="preview" title="' + attr(label) + '" sandbox="" srcdoc="' +
    attr(nativeInner) + '" width="600" height="250"></iframe>' + tail;
const preactInner = innerHead + peerRender(peerH(peer.Report, { name: label })) + innerTail;
const preact = head + peerRender(peerH(peer.Preview, { document: preactInner, name: label })) + tail;
const inner = await innerDocument();
const comparisons = { '/native': native, '/preact': preact };
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const worker = spawn(serverNode, ['--unhandled-rejections=strict', '--input-type=module', '-e',
    `import {startServer} from './server.mjs'; const app=await startServer(${JSON.stringify(comparisons)}, true); process.on("message", () => app.release()); console.log(JSON.stringify({origin:app.origin,node:process.version}));`],
    { cwd: new URL('.', import.meta.url), stdio: ['ignore','pipe','inherit','ipc'] });
try {
    const app = await new Promise((resolve, reject) => {
        worker.stdout.once('data', chunk => resolve(JSON.parse(chunk)));
        worker.once('error', reject);
        worker.once('exit', code => reject(Error('Server exited: ' + code)));
    });
    const measure = bytes => ({ bytes: bytes.length, gzip: gzipSync(bytes).length, brotli: brotliCompressSync(bytes).length,
        sha256: createHash('sha256').update(bytes).digest('hex') });
    const receipt = { controllerNode: process.version, serverNode: app.node, browser: browser.version(), outputs: {}, cases: {}, negatives: {} };
    const expected = { label, title: label, chartTitle: label + ': 8 items', chartLabel: label, table: label, count: '8',
        svgNamespace: 'http://www.w3.org/2000/svg', htmlNamespace: 'http://www.w3.org/1999/xhtml', barWidth: 80, unexpected: 0, scripts: 0 };
    let sync;
    for (const path of ['/native','/preact','/sync','/resolved','/ordered']) {
        const response = await fetch(app.origin + path);
        assert.equal(response.status, 200);
        const bytes = Buffer.from(await response.arrayBuffer());
        receipt.outputs[path] = measure(bytes);
        if (path === '/sync') sync = bytes;
        if (path === '/resolved' || path === '/ordered') assert.deepEqual(bytes,sync);
    }
    const progressive = await fetch(app.origin + '/progressive');
    assert.equal(progressive.status, 200);
    const nonce = /script-src 'nonce-([^']+)'/.exec(progressive.headers.get('content-security-policy'))[1];
    const reader = progressive.body.getReader();
    const shell = [];
    do {
        const part = await reader.read(); assert.equal(part.done, false);
        shell.push(Buffer.from(part.value));
    } while (!Buffer.concat(shell).includes('id="waiting"'));
    const first = Buffer.concat(shell);
    assert.doesNotMatch(first.toString(), /id="preview"/);
    worker.send('release');
    const rest = [];
    for (;;) { const part = await reader.read(); if (part.done) break; rest.push(Buffer.from(part.value)); }
    const body = Buffer.concat([first,...rest]).toString();
    assert.match(body, /id="preview"/);
    assert.equal(body.split('nonce="' + nonce + '"').length - 1, 2);
    receipt.progressive = { shellBeforePreview: true, bytes: Buffer.byteLength(body), scriptsWithMatchingNonce: 2 };
    for (const [path, js] of [['/native',false],['/preact',false],['/sync',false],['/resolved',false],['/ordered',false],['/progressive',true]]) {
        const context = await browser.newContext({ javaScriptEnabled: js });
        const page = await context.newPage();
        await page.goto(app.origin + path, { waitUntil: path === '/progressive' ? 'commit' : 'domcontentloaded' });
        if (path === '/progressive') {
            await page.locator('#waiting').waitFor();
            assert.equal(await page.locator('#preview').count(), 0);
            worker.send('release');
        }
        const iframe = page.locator('#preview');
        const frame = page.frameLocator('#preview');
        await frame.locator('#label').waitFor();
        const snapshot = await frame.locator('main').evaluate(root => {
            const q = id => root.querySelector(id);
            return {label:q('#label').textContent,title:q('#label').getAttribute('title'),chartTitle:q('#chart-title').textContent,
                chartLabel:q('#chart-label').textContent,table:q('th').textContent,count:q('td').textContent,
                svgNamespace:q('svg').namespaceURI,htmlNamespace:root.namespaceURI,barWidth:q('#bar').getBBox().width,
                unexpected:root.querySelectorAll('#unexpected').length,scripts:root.ownerDocument.scripts.length};
        });
        assert.deepEqual(snapshot, expected);
        const outer = await iframe.evaluate(el => ({ title:el.title,sandbox:el.getAttribute('sandbox'),isolated:el.contentDocument===null,
            unexpected:document.querySelectorAll('#unexpected').length,source:el.getAttribute('srcdoc') }));
        assert.equal(outer.title,label); assert.equal(outer.sandbox,''); assert.equal(outer.isolated,true); assert.equal(outer.unexpected,0);
        assert.equal(outer.source,path==='/native'?nativeInner:path==='/preact'?preactInner:inner);
        receipt.cases[path] = {snapshot,outer:{title:outer.title,sandbox:outer.sandbox,isolated:outer.isolated,unexpected:outer.unexpected},
            inner:measure(Buffer.from(outer.source)),js};
        await context.close();
    }
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(app.origin + '/progressive', { waitUntil: 'commit' });
    await page.locator('#waiting').waitFor();
    assert.equal(await page.locator('#preview').count(),0);
    worker.send('release');
    await page.locator('#waiting').focus(); await page.keyboard.press('Enter');
    await page.locator('#report').waitFor(); assert.equal(await page.locator('#label').textContent(),label);
    receipt.cases.fallback = { keyboardDirectReport:true, label };
    for (const path of ['/outer-only','/no-sandbox']) {
        await page.goto(app.origin+path);
        const iframe = page.locator('#preview'), frame=page.frameLocator('#preview');
        if (path==='/outer-only') {
            await frame.locator('#unexpected').waitFor();
            assert.equal(await frame.locator('#unexpected').textContent(),'draft');
            assert.equal(await page.locator('#unexpected').count(),0);
            receipt.negatives.outerOnly = { nestedElement:true,outerElement:false };
        } else {
            await frame.locator('#label').waitFor();
            assert.equal(await iframe.evaluate(el=>el.contentDocument!==null),true);
            receipt.negatives.noSandbox = { parentCanAccessDocument:true };
        }
    }
    await context.close();
    console.log(JSON.stringify(receipt,null,2));
} finally {
    worker.kill();
    await browser.close();
}
