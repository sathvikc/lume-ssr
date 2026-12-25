// Source-only experiment for the exact 0.4.0 private stream protocol.
// Do not use this transformation as an application adapter.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { setImmediate as turn } from 'node:timers/promises';
import { h, renderDocument, renderToStream, Suspense } from 'lume-ssr';

const [playwrightPath, chromiumPath, driverPath] = process.argv.slice(2);
assert(playwrightPath && chromiumPath && driverPath, 'Supply Playwright, Chrome executable, experimental driver');
const { chromium } = await import(playwrightPath);
const browser = await chromium.launch({ executablePath: chromiumPath, chromiumSandbox: true, headless: true });
const driver = await readFile(driverPath);
const parentValue = 'Parent ready <img src="/unexpected"> & tea';
const childValue = 'Child ready </template><b>text</b>';
// Frozen from 0.4.0; explicitly refuse an unexpected format. The source-only
// prototype converts only this fixture's whole renderer output chunks.
const helper = "window.$lume=window.$lume||function(i){var s=document.currentScript,t=s&&s.previousElementSibling,p=document.querySelectorAll('div[data-lume-boundary=\"'+i+'\"]');if(t&&t.matches('template[data-lume-chunk=\"'+i+'\"]')){if(p.length===1)p[0].replaceWith(t.content);t.remove();}};";

function gate() {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    promise.catch(() => {});
    return { promise, resolve, reject };
}
async function within(promise, name) {
    let timer;
    try {
        return await Promise.race([promise, new Promise((_, reject) => {
            timer = setTimeout(() => reject(Error('Timed out: ' + name)), 8000);
        })]);
    } finally { clearTimeout(timer); }
}
function scenario(mode, shape = 'ordinary') {
    return { mode, shape, parent: gate(), child: gate(), retired: gate(), sibling: gate(),
        driverGate: gate(), driverStarted: gate(), finished: gate(), stopped: gate(),
        controller: new AbortController(), nonce: randomBytes(18).toString('base64'), original: [], transmitted: [], requests: 0, driverBodyBytesWritten: 0,
        retiredRecoveries: 0, recoveries: 0 };
}
function page(item) {
    if (item.shape === 'duplicate' || item.shape === 'missing') return h('main', null,
        item.shape === 'duplicate' ? h('div', { 'data-lume-boundary': '0', id: 'unrelated' }, 'unrelated') : null,
        h('section', { id: 'zone' }, h(Suspense, { fallback: 'waiting' },
            h('p', { id: 'done' }, item.parent.promise))));
    const nested = h(Suspense, { fallback: h('p', { id: 'nested-wait' }, 'Nested waiting'),
        onError: () => 'unused nested error' }, h('p', { id: 'nested-done' }, item.child.promise));
    const retired = h(Suspense, { fallback: h('p', { id: 'old-wait' }, 'Old waiting'),
        onError: () => { item.retiredRecoveries++; return 'unexpected old recovery'; } },
        h('p', { id: 'old-done' }, item.retired.promise));
    return h('main', null,
        h('h1', null, 'Supply status'),
        h('label', { htmlFor: 'stable' }, 'Note'),
        h('input', { id: 'stable', value: 'initial' }),
        h('section', { id: 'parent' },
            h(Suspense, {
                fallback: h('div', null, h('p', { id: 'parent-wait' }, 'Parent waiting'), retired),
                onError(error) {
                    item.recoveries++;
                    if (item.shape === 'fatal') throw error;
                    return h('p', { id: 'recovered' }, 'Recovered safely');
                }
            }, h('article', null, h('p', { id: 'parent-ready' }, item.parent.promise), nested))),
        h('section', { id: 'sibling' }, h(Suspense, { fallback: h('p', { id: 'sibling-wait' }, 'Sibling waiting') },
            h('p', { id: 'sibling-done' }, item.sibling.promise))));
}
function transform(item, text) {
    if (item.original.length === 1) {
        const shellSuffix = '<script nonce="' + item.nonce + '">' + helper + '</script>';
        assert(text.endsWith(shellSuffix), 'Unexpected shell protocol');
        return text.slice(0, -shellSuffix.length);
    }
    const id = /^<template data-lume-chunk="(\d+)">/.exec(text)?.[1];
    assert(id !== undefined, 'Unexpected replacement protocol');
    const suffix = '<script nonce="' + item.nonce + '">$lume(' + id + ')</script>';
    assert(text.endsWith('</template>' + suffix), 'Unexpected replacement suffix');
    return text.slice(0, -suffix.length) + '<script src="/driver/' + item.path + '.js"></script>';
}
const cases = new Map();
const server = createServer(async (req, res) => {
    const driverName = /^\/driver\/([a-z-]+)\.js$/.exec(req.url)?.[1];
    if (driverName) {
        const item = cases.get(driverName);
        if (!item) return res.writeHead(404).end();
        item.requests++;
        item.driverStarted.resolve();
        if (item.mode === 'late') {
            const closed = gate();
            res.once('close', closed.resolve);
            await Promise.race([item.driverGate.promise, closed.promise]);
        }
        if (item.mode === 'missing-driver') return res.writeHead(404).end('Not found');
        if (!res.destroyed) {
            item.driverBodyBytesWritten += driver.length;
            res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8',
                'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' }).end(driver);
        }
        return;
    }
    const item = cases.get(req.url?.slice(1));
    if (!item) return res.writeHead(404).end();
    const external = ['external', 'late', 'blocked', 'disabled', 'missing-driver', 'external-no-style'].includes(item.mode);
    const policy = item.mode === 'nonce' ? "script-src 'nonce-" + item.nonce + "'" :
        item.mode === 'blocked' || item.mode === 'buffered' ? "script-src 'none'" : "script-src 'self'";
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.setHeader('content-security-policy', "default-src 'none'; " + policy +
        "; style-src " + (item.mode === 'external-no-style' ? "'none'" : "'unsafe-inline'") + "; base-uri 'none'");
    const stream = renderToStream(() => renderDocument({
        head: h('title', null, 'Supply status'), body: page(item)
    }), {}, {
        signal: item.controller.signal, nonce: item.nonce, progressive: item.mode !== 'buffered'
    });
    const reader = stream.getReader();
    res.once('close', () => {
        if (!res.writableFinished) { item.controller.abort(Error('client disconnected')); reader.cancel().catch(() => {}); }
    });
    try {
        for (;;) {
            const { value, done } = await reader.read();
            if (done || res.destroyed) break;
            const text = new TextDecoder().decode(value);
            item.original.push(text);
            const output = external ? transform(item, text) : text;
            item.transmitted.push(output);
            res.write(output);
        }
        if (!res.destroyed) res.end();
        item.finished.resolve();
    } catch (error) {
        item.failure = error;
        res.destroy();
    } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
        item.stopped.resolve();
    }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const metrics = [];
async function visit(path, item, run, expectedPolicyBlock = false) {
    item.path = path; cases.set(path, item);
    const context = await browser.newContext({ javaScriptEnabled: item.mode !== 'disabled' && item.mode !== 'buffered' });
    const blocked = [], scriptErrors = [], styleErrors = [], errors = [];
    // Interception blocks any non-loopback request and disables browser HTTP
    // caching. Request counts below are not a prediction of warm-cache loads.
    await context.route('**/*', route => {
        if (new URL(route.request().url()).origin === origin) return route.continue();
        blocked.push(route.request().url()); return route.abort();
    });
    const tab = await context.newPage();
    tab.setDefaultTimeout(8000);
    tab.on('pageerror', error => errors.push(error.message));
    tab.on('console', message => {
        if (message.type() === 'error' && /Content Security Policy/i.test(message.text()) &&
            /script-src|inline script/i.test(message.text())) scriptErrors.push(message.text());
        if (message.type() === 'error' && /Content Security Policy/i.test(message.text()) &&
            /style-src|inline style/i.test(message.text())) styleErrors.push(message.text());
    });
    try {
        const navigation = tab.goto(origin + '/' + path, { waitUntil: 'commit' });
        if (item.mode === 'buffered') {
            item.parent.resolve(parentValue); item.child.resolve(childValue);
            item.sibling.resolve('Sibling ready');
        }
        const response = await navigation;
        assert.equal(response.status(), 200);
        await tab.waitForFunction(() => document.compatMode === 'CSS1Compat');
        await run(tab);
        assert.deepEqual(blocked, []);
        assert.deepEqual(errors, []);
        if (expectedPolicyBlock) assert(scriptErrors.length > 0);
        else assert.deepEqual(scriptErrors, []);
        if (item.mode === 'external-no-style') assert(styleErrors.length > 0);
        else assert.deepEqual(styleErrors, []);
        const bodyBytes = item.transmitted.reduce((n, text) => n + Buffer.byteLength(text), 0);
        metrics.push({ path, mode: item.mode, bodyBytes, driverRequests: item.requests, driverFileBytes: driver.length, driverBodyBytesWritten: item.driverBodyBytesWritten,
            chunks: item.original.length });
    } finally {
        item.driverGate.resolve();
        await context.close();
        cases.delete(path);
    }
}
async function editable(tab) {
    const input = tab.getByRole('textbox', { name: 'Note' });
    await input.waitFor();
    await input.fill('Edited & kept'); await input.focus();
    return await input.elementHandle();
}
async function preserved(tab, handle) {
    assert.equal(await tab.locator('#stable').inputValue(), 'Edited & kept');
    assert(await handle.evaluate(node => node.isConnected && node === document.activeElement));
}
async function finalDOM(tab, item, handle) {
    await tab.locator('#nested-done').waitFor();
    await tab.locator('#sibling-done').waitFor();
    await tab.waitForLoadState('load');
    assert.equal(await tab.locator('#parent-ready').textContent(), parentValue);
    assert.equal(await tab.locator('#nested-done').textContent(), childValue);
    assert.equal(await tab.locator('#sibling-done').textContent(), 'Sibling ready');
    assert.equal(await tab.locator('#old-wait,#old-done,template[data-lume-chunk],[data-lume-boundary]').count(), 0);
    assert.equal(await tab.locator('main img,main b').count(), 0);
    if (handle) await preserved(tab, handle);
    assert.equal(item.retiredRecoveries, 0);
    if (item.mode === 'nonce') assert.deepEqual(await tab.locator('script').evaluateAll(nodes => nodes.map(node => node.nonce)),
        Array(item.original.length).fill(item.nonce));
    else if (item.mode !== 'buffered') {
        assert.equal(await tab.locator('script:not([src])').count(), 0);
        assert.equal(await tab.evaluate(() => typeof window.$lume), 'undefined');
    }
    return await tab.locator('main').first().innerHTML();
}
try {
    let reference;
    for (const mode of ['nonce', 'external', 'late', 'external-no-style']) {
        const item = scenario(mode);
        await visit(mode, item, async tab => {
            const handle = await editable(tab);
            await tab.locator('#parent-wait').waitFor();
            if (mode === 'external-no-style') {
                assert.equal(await tab.locator('#parent > [data-lume-boundary]').evaluate(node => getComputedStyle(node).display), 'block');
            }
            item.sibling.resolve('Sibling ready');
            if (mode === 'late') {
                await within(item.driverStarted.promise, 'external driver request');
                // The complete shell has been seen but this classic script
                // blocks parsing of subsequent chunks until it loads.
                item.parent.resolve(parentValue); item.child.resolve(childValue);
                await within(item.finished.promise, 'all server output while driver held');
                assert.equal(await tab.locator('#sibling-wait').count(), 1);
                assert.equal(await tab.locator('#parent-wait').count(), 1);
                assert.equal(await tab.locator('#nested-done,#sibling-done').count(), 0);
                item.driverGate.resolve();
            } else {
                await tab.locator('#sibling-done').waitFor();
                assert.equal(await tab.locator('#parent-wait').count(), 1);
                item.parent.resolve(parentValue);
                await tab.locator('#nested-wait').waitFor();
                assert.equal(await tab.locator('#old-wait').count(), 0);
                item.child.resolve(childValue);
            }
            const dom = await finalDOM(tab, item, handle);
            item.retired.reject(Error('retired fallback')); await turn();
            assert.equal(item.retiredRecoveries, 0);
            assert.equal(item.original.length, 4);
            if (reference === undefined) reference = dom;
            else assert.equal(dom, reference);
        });
    }

    for (const mode of ['inline-self', 'blocked', 'disabled', 'missing-driver']) {
        const item = scenario(mode);
        await visit(mode, item, async tab => {
            await tab.locator('#parent-wait').waitFor();
            if (mode === 'external-no-style') {
                assert.equal(await tab.locator('#parent > [data-lume-boundary]').evaluate(node => getComputedStyle(node).display), 'block');
            }
            item.sibling.resolve('Sibling ready'); item.parent.resolve(parentValue); item.child.resolve(childValue);
            await tab.waitForLoadState('load');
            assert.equal(await tab.locator('#parent-wait').count(), 1);
            assert.equal(await tab.locator('#old-wait').count(), 1);
            assert.equal(await tab.locator('#sibling-wait').count(), 1);
            assert.equal(await tab.locator('#parent-ready,#sibling-done,#nested-done').count(), 0);
            assert.equal(await tab.locator('template[data-lume-chunk]').count(), 3);
            item.retired.reject(Error('retired fallback'));
        }, mode === 'inline-self' || mode === 'blocked');
    }

    const buffered = scenario('buffered');
    // Buffered Suspense never renders its unused fallback; release its
    // synthetic descendant too because the nested expression is eager.
    buffered.retired.resolve('unused');
    await visit('buffered', buffered, async tab => {
        await finalDOM(tab, buffered);
        assert.equal(await tab.locator('script').count(), 0);
        assert.equal(buffered.original.length, 1);
    });

    const recovery = scenario('external', 'recovery');
    await visit('recovery', recovery, async tab => {
        await tab.locator('#parent-wait').waitFor();
        recovery.sibling.resolve('Sibling ready');
        await tab.locator('#sibling-done').waitFor();
        recovery.parent.reject(Error('fixture failure'));
        await tab.locator('#recovered').waitFor();
        await tab.waitForLoadState('load');
        recovery.child.reject(Error('discarded child')); recovery.retired.reject(Error('retired fallback'));
        await turn();
        assert.equal(recovery.recoveries, 1); assert.equal(recovery.retiredRecoveries, 0);
        assert.equal(await tab.locator('template[data-lume-chunk],[data-lume-boundary]').count(), 0);
    });

    for (const shape of ['duplicate', 'missing']) {
        const item = scenario('external', shape);
        await visit(shape, item, async tab => {
            await tab.locator('#zone').waitFor();
            if (shape === 'missing') await tab.locator('#zone [data-lume-boundary]').evaluate(node => node.remove());
            item.parent.resolve('Ready');
            await tab.waitForLoadState('load');
            assert.equal(await tab.locator('#done,template[data-lume-chunk]').count(), 0);
            assert.equal(await tab.locator('#zone').textContent(), shape === 'duplicate' ? 'waiting' : '');
            if (shape === 'duplicate') assert.equal(await tab.locator('#unrelated').textContent(), 'unrelated');
        });
    }

    const fatal = scenario('external', 'fatal');
    await visit('fatal', fatal, async tab => {
        await tab.locator('#parent-wait').waitFor();
        fatal.parent.reject(Error('fatal recovery'));
        await within(fatal.stopped.promise, 'fatal stream stop');
        assert.equal(fatal.failure?.message, 'fatal recovery');
        assert.equal(fatal.original.length, 1);
        assert.equal(await tab.locator('#parent-wait').count(), 1);
        assert.equal(fatal.requests, 0);
        fatal.retired.reject(Error('unused')); fatal.child.reject(Error('unused')); fatal.sibling.reject(Error('unused'));
    });

    const cancelled = scenario('external');
    await visit('cancelled', cancelled, async tab => {
        await tab.locator('#parent-wait').waitFor();
        await tab.close();
        await within(cancelled.stopped.promise, 'client disconnect');
        cancelled.parent.reject(Error('discarded')); cancelled.child.reject(Error('discarded'));
        cancelled.sibling.reject(Error('discarded')); cancelled.retired.reject(Error('discarded'));
        await turn();
        assert(cancelled.controller.signal.aborted);
        assert.equal(cancelled.recoveries + cancelled.retiredRecoveries, 0);
        assert.equal(cancelled.original.length, 1); assert.equal(cancelled.requests, 0);
    });
    // Disconnect after the browser has requested but not received the
    // external script, while the server still has pending region work.
    const stalled = scenario('late');
    await visit('late-cancel', stalled, async tab => {
        await tab.locator('#parent-wait').waitFor();
        stalled.sibling.resolve('Sibling ready');
        await within(stalled.driverStarted.promise, 'held driver request');
        await tab.close();
        await within(stalled.stopped.promise, 'held-driver client disconnect');
        stalled.driverGate.resolve();
        stalled.parent.reject(Error('discarded')); stalled.child.reject(Error('discarded'));
        stalled.retired.reject(Error('discarded'));
        await turn();
        assert(stalled.controller.signal.aborted);
        assert.equal(stalled.recoveries + stalled.retiredRecoveries, 0);
        assert.equal(stalled.original.length, 2);
        // HTML reader cancellation is independent of the outstanding static
        // resource request; do not claim that closing the page stops its bytes.
    });
    console.log(JSON.stringify({ browser: browser.version(), metrics }, null, 2));
} finally {
    for (const item of cases.values()) {
        item.driverGate.resolve(); item.parent.resolve('cleanup'); item.child.resolve('cleanup');
        item.sibling.resolve('cleanup'); item.retired.resolve('cleanup');
    }
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await browser.close();
}
