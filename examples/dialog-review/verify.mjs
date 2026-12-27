import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startServer, head, tail } from './server.mjs';

const [tools, playwright, executablePath, serverNode] = process.argv.slice(2);
const require = createRequire(join(tools, 'package.json'));
const ts = require('typescript59');
const { h: peerH } = await import(pathToFileURL(require.resolve('preact')));
const { renderToString: peerRender } = await import(pathToFileURL(join(tools, 'node_modules/preact-render-to-string/dist/index.mjs')));
const { chromium } = await import(pathToFileURL(playwright));
const native = (await readFile(new URL('native.html', import.meta.url), 'utf8')).trimEnd();
const source = await readFile(new URL('view.tsx', import.meta.url), 'utf8');
// Same authored view, ordinary automatic Preact transform; only Lume's actual
// consumer is strict type-checked. The independent renderer is runtime-only.
const peerFile = join(tools, 'dialog-review-peer.mjs');
await writeFile(peerFile, ts.transpileModule(source, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX,
    jsxImportSource: 'preact'
} }).outputText);
const peer = await import(pathToFileURL(peerFile));
await unlink(peerFile);
const preact = head + peerRender(peerH(peer.Page, { variant: 'modal', status: peerH(peer.Status, null) })) + tail;
const options = { hold: true, comparisons: { '/native': native, '/preact': preact } };
async function launch() {
    if (!serverNode) {
        const app = await startServer(options);
        return { ...app, node: process.version, readSubmissions: async () => app.submissions };
    }
    const worker = fork(new URL('worker.mjs', import.meta.url), [], { execPath: serverNode });
    const pending = new Map();
    let id = 0;
    worker.on('message', message => {
        const promise = pending.get(message.id);
        if (!promise) return;
        pending.delete(message.id);
        if (message.error) promise.reject(Error(message.error));
        else promise.resolve(message.result);
    });
    const failPending = error => {
        for (const promise of pending.values()) promise.reject(error);
        pending.clear();
    };
    worker.on('error', failPending);
    worker.on('exit', (code, signal) => failPending(Error('Fixture worker exited: ' + (signal ?? code))));
    const rpc = (command, value) => new Promise((resolve,reject) => {
        const key = ++id;
        pending.set(key, { resolve, reject });
        worker.send({ id: key, command, value });
    });
    const boot = await rpc('start', options);
    return { ...boot, release: () => rpc('release'), readSubmissions: () => rpc('submissions'), close: () => rpc('close') };
}
const app = await launch();
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const hash = html => createHash('sha256').update(html).digest('hex');
const initial = { quantity: '2', delivery: 'pickup', notify: true, note: '' };
const draft = { quantity: '5', delivery: 'ship', notify: false, note: 'Draft note' };
const note = '<img src=x onerror=alert(1)> & "sample"\nsecond line';
const final = { quantity: '3', delivery: 'ship', notify: false, note };
const expectedForm = [['item','Tea & <coffee>'],['quantity','3'],['delivery','ship'],['note',note],['intent','confirm']];
const expectedWire = expectedForm.map(([name,value]) => [name, value.replace(/\n/g,'\r\n')]);
const receipt = { controllerNode: process.version, serverNode: app.node, browser: browser.version(), outputs: {}, cases: {}, negatives: {} };
const fields = page => page.evaluate(() => ({
    quantity: document.querySelector('#quantity').value,
    delivery: document.querySelector('#delivery').value,
    notify: document.querySelector('#notify').checked,
    note: document.querySelector('#note').value
}));
async function edit(page, values) {
    await page.locator('#quantity').fill(values.quantity);
    await page.locator('#delivery').selectOption(values.delivery);
    await page.locator('#notify').setChecked(values.notify);
    await page.locator('#note').fill(values.note);
}
async function keyboardActivate(page, selector) {
    await page.locator(selector).focus();
    await page.keyboard.press('Enter');
}
const dialogState = page => page.evaluate(() => {
    const dialog = document.querySelector('#review');
    return { open: dialog.open, modal: dialog.matches(':modal'), returnValue: dialog.returnValue,
        focus: document.activeElement.id };
});
async function open(page) {
    await keyboardActivate(page, '#open');
    await page.locator('#review[open]').waitFor();
    const state = await dialogState(page);
    assert.equal(state.modal, true);
    assert.equal(state.focus, 'quantity');
    return state;
}
async function closed(page) {
    await page.locator('#review[open]').waitFor({ state: 'detached' });
    const state = await dialogState(page);
    assert.equal(state.open, false);
    assert.equal(state.focus, 'open');
    return state;
}
async function submit(page) {
    const entries = await page.evaluate(() => [...new FormData(document.querySelector('#request'), document.querySelector('#confirm'))]);
    assert.deepEqual(entries, expectedForm);
    const before = (await app.readSubmissions()).length;
    await Promise.all([page.waitForURL('**/receipt'), keyboardActivate(page, '#confirm')]);
    assert.equal((await app.readSubmissions()).length, before + 1);
    const wire = (await app.readSubmissions()).at(-1);
    assert.equal(wire.valid, true);
    assert.deepEqual(wire.entries, expectedWire);
    assert.equal(wire.body, new URLSearchParams(expectedWire).toString());
    assert.equal(await page.locator('h1').innerText(), 'Request preview — nothing saved');
    assert.equal(await page.locator('[data-field="note"]').textContent(), note);
    assert.equal(await page.locator('img').count(), 0);
    return { entries, wire };
}
try {
    for (const path of ['/native','/preact','/sync','/resolved','/ordered']) {
        const html = await (await fetch(app.origin + path)).text();
        receipt.outputs[path] = { bytes: Buffer.byteLength(html), sha256: hash(html), gzip: gzipSync(html,{level:6}).length, brotli: brotliCompressSync(html).length, scriptFree: !html.includes('<script') };
        assert.equal(receipt.outputs[path].scriptFree, true);
    }
    assert.deepEqual(receipt.outputs['/sync'], receipt.outputs['/resolved']);
    assert.deepEqual(receipt.outputs['/sync'], receipt.outputs['/ordered']);
    let previousNonce;
    for (const [name, path, scripts] of [
        ['native','/native',false], ['preact','/preact',false], ['sync','/sync',false],
        ['resolved','/resolved',false], ['ordered','/ordered',false],
        ['progressive-nojs','/progressive',false], ['progressive','/progressive',true]
    ]) {
        const context = await browser.newContext({ javaScriptEnabled: scripts });
        const page = await context.newPage();
        const errors = [], receiptRequests = [];
        page.on('request', request => {
            if (new URL(request.url()).pathname === '/receipt') receiptRequests.push(request.method());
        });
        page.on('pageerror', error => errors.push(error.message));
        const before = (await app.readSubmissions()).length;
        const progressing = path === '/progressive';
        const response = await page.goto(app.origin + path, { waitUntil: progressing ? 'commit' : 'load' });
        if (progressing) await page.locator('#waiting').waitFor();
        const entry = await open(page);
        assert.deepEqual(await fields(page), initial);
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'delivery');
        const cdp = await context.newCDPSession(page);
        const ax = await cdp.send('Accessibility.getFullAXTree');
        const namedDialog = ax.nodes.find(node => node.role?.value === 'dialog' && node.name?.value === 'Review supply request');
        assert.ok(namedDialog);
        assert.ok(namedDialog.properties.some(prop => prop.name === 'modal' && prop.value.value === true));
        await cdp.detach();
        const result = { entry, initial: await fields(page), accessibility: { role: 'dialog', name: 'Review supply request', modal: true } };
        if (progressing) {
            await edit(page, draft);
            const oldInput = await page.locator('#note').elementHandle();
            await page.locator('#note').focus();
            await app.release();
            await page.waitForLoadState('load');
            if (scripts) await page.locator('#status').waitFor();
            else assert.equal(await page.locator('#waiting').count(), 1);
            const preserved = await page.evaluate(old => old === document.querySelector('#note') && old === document.activeElement, oldInput);
            assert.equal(preserved, true);
            assert.deepEqual(await fields(page), draft);
            const csp = response.headers()['content-security-policy'];
            const nonce = csp.match(/script-src 'nonce-([^']+)'/)[1];
            assert.notEqual(nonce, previousNonce);
            previousNonce = nonce;
            const scriptNonces = await page.evaluate(() => [...document.scripts].map(script => script.nonce));
            assert.ok(scriptNonces.length > 0 && scriptNonces.every(n => n === nonce));
            result.progressive = { scripts, fallback: await page.locator('#waiting').count(),
                completed: await page.locator('#status').count(), preserved, values: await fields(page), nonceMatch: true, freshNonce: true,
                wireBytes: (await response.body()).length, scriptsCount: scriptNonces.length };
            await keyboardActivate(page, '#reset');
            assert.deepEqual(await fields(page), initial);
        }
        assert.equal(await page.locator('#note').evaluate(el => el.validity.valueMissing), true);
        await keyboardActivate(page, '#confirm');
        assert.equal((await app.readSubmissions()).length, before);
        assert.equal((await dialogState(page)).open, true);
        result.invalidConfirm = await dialogState(page);
        await keyboardActivate(page, '#cancel');
        result.invalidCancel = await closed(page);
        assert.equal(result.invalidCancel.returnValue, 'cancel');
        assert.equal((await app.readSubmissions()).length, before);
        await open(page);
        await edit(page, draft);
        await keyboardActivate(page, '#cancel');
        await closed(page);
        await open(page);
        result.reopened = await fields(page);
        assert.deepEqual(result.reopened, draft);
        await keyboardActivate(page, '#reset');
        result.reset = await fields(page);
        assert.deepEqual(result.reset, initial);
        await page.keyboard.press('Escape');
        result.escape = await closed(page);
        assert.equal((await app.readSubmissions()).length, before);
        await open(page);
        assert.deepEqual(await fields(page), initial);
        await edit(page, final);
        result.submit = await submit(page);
        assert.equal((await app.readSubmissions()).length, before + 1);
        assert.deepEqual(errors, []);
        assert.deepEqual(receiptRequests, ['POST']);
        result.receiptRequests = receiptRequests;
        receipt.cases[name] = result;
        await context.close();
    }
    // Always-visible native link and separate form, independent of invoker support.
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    const receiptRequests = [];
    page.on('request', request => {
        if (new URL(request.url()).pathname === '/receipt') receiptRequests.push(request.method());
    });
    await page.goto(app.origin + '/sync');
    await Promise.all([page.waitForURL('**/review'), keyboardActivate(page, '#fallback')]);
    assert.equal(await page.locator('dialog').count(), 0);
    assert.deepEqual(await fields(page), initial);
    const before = (await app.readSubmissions()).length;
    await Promise.all([page.waitForURL('**/sync'), keyboardActivate(page, '#cancel')]);
    assert.equal((await app.readSubmissions()).length, before);
    await Promise.all([page.waitForURL('**/review'), keyboardActivate(page, '#fallback')]);
    await edit(page, final);
    receipt.cases.fallback = { submit: await submit(page), receiptRequests: [...receiptRequests] };
    assert.deepEqual(receiptRequests, ['POST']);
    await page.goto(app.origin + '/bad-cancel');
    await open(page);
    const negativeStart = (await app.readSubmissions()).length;
    await keyboardActivate(page, '#cancel');
    assert.equal((await dialogState(page)).open, true);
    assert.equal((await app.readSubmissions()).length, negativeStart);
    receipt.negatives.cancelWithValidation = await dialogState(page);
    await page.locator('#note').fill('Valid now');
    await keyboardActivate(page, '#cancel');
    assert.equal((await closed(page)).returnValue, 'cancel');
    await page.goto(app.origin + '/outside-dialog');
    await page.locator('#note').fill('Valid now');
    await keyboardActivate(page, '#cancel');
    assert.equal(page.url(), app.origin + '/outside-dialog');
    assert.equal((await app.readSubmissions()).length, negativeStart);
    assert.deepEqual(receiptRequests, ['POST']);
    receipt.negatives.dialogMethodOutsideDialog = { navigation: false, requests: 0, values: await fields(page) };
    // Server-side validation remains necessary; fake duplicate values are refused.
    const bad = await fetch(app.origin + '/receipt', { method: 'POST',
        body: new URLSearchParams([...expectedWire, ['quantity','4']]) });
    assert.equal(bad.status, 422);
    receipt.negatives.duplicateQuantity = bad.status;
    await context.close();
    console.log(JSON.stringify(receipt,null,2));
} finally { await browser.close(); await app.close(); }
