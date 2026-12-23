// Loopback HTTP. Pass Playwright Core ESM and Chromium paths, or "firefox" second.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { h, raw, renderToStream, renderToString, Suspense } from 'lume-ssr';

const { chromium, firefox } = await import(process.argv[2] || 'playwright-core');
const browser = process.argv[3] === 'firefox' ? await firefox.launch() :
    await chromium.launch({ executablePath: process.argv[3], chromiumSandbox: true });

function deferred() {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}

const routes = new Map();
const server = createServer((req, res) => {
    const serve = routes.get(req.url);
    if (!serve) return res.writeHead(404).end();
    serve(res).catch(error => res.destroy(error));
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const url = 'http://127.0.0.1:' + server.address().port;

async function visit(mode, render, inspect, {
    progressive, nonce, csp = mode === 'csp' ? "script-src 'none'" : undefined,
    javaScriptEnabled = mode !== 'disabled'
} = {}) {
    const page = await browser.newPage({ javaScriptEnabled });
    page.setDefaultTimeout(8000);
    const errors = [], chunks = [], cancelled = deferred();
    page.on('pageerror', error => errors.push(error.message));
    const path = '/' + mode;
    routes.set(path, async res => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        if (csp) res.setHeader('Content-Security-Policy', csp);
        const reader = renderToStream(render, {}, { progressive, nonce }).getReader();
        res.on('close', () => reader.cancel().then(cancelled.resolve, cancelled.reject));
        // Commit the navigation even when the renderer is waiting for every row.
        res.write('<!doctype html><title>Inventory</title>');
        while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            chunks.push(new TextDecoder().decode(value));
            res.write(value);
        }
        res.end();
    });
    try {
        await page.goto(url + path, { waitUntil: 'commit' });
        await inspect(page, chunks, cancelled);
        assert.deepEqual(errors, []);
    } finally {
        routes.delete(path);
        if (!page.isClosed()) await page.close();
    }
}

async function nested(mode) {
    const parent = deferred(), child = deferred();
    const render = () => h('main', null,
        h(Suspense, { fallback: 'parent', onError: () => 'recovered' },
            h('section', null, h(Suspense, { fallback: 'child' }, child.promise), '/', parent.promise))
    );
    await visit(mode, render, async (page, chunks, cancelled) => {
        const main = page.locator('main');
        assert.equal(await main.textContent(), 'parent');
        assert.equal(chunks.length, 1);
        if (mode === 'disconnect') {
            await page.close();
            const timeout = setTimeout(() => cancelled.reject(new Error('HTTP disconnect missing')), 8000);
            try {
                await cancelled.promise;
            } finally {
                clearTimeout(timeout);
            }
            child.reject('unused');
            parent.reject('unused');
            await new Promise(resolve => setImmediate(resolve));
            assert.equal(chunks.length, 1);
            return;
        }
        if (mode === 'child-first') child.resolve('done');
        if (mode === 'failed') parent.reject('parent');
        else parent.resolve('done');
        if (mode === 'parent-first') {
            assert.equal(await page.locator('section').textContent(), 'child/done');
            assert.equal(chunks.length, 2);
        }
        if (mode !== 'failed') child.resolve('done');
        await page.waitForLoadState('load');
        assert.match(chunks[1], /data-lume-chunk="1"/);
        if (mode === 'failed') {
            assert.equal(await main.textContent(), 'recovered');
            assert.equal(chunks.length, 2);
            child.reject('unused');
        } else {
            assert.equal(chunks.length, 3);
            assert.match(chunks[2], /data-lume-chunk="0"/);
            if (mode === 'csp' || mode === 'disabled') {
                assert.equal(await main.textContent(), 'parent');
                assert.equal(await page.locator('template[data-lume-chunk]').count(), 2);
                return;
            }
            assert.equal(await main.innerHTML(), '<section>done/done</section>');
        }
        assert.equal(await page.locator('template,[data-lume-boundary]').count(), 0);
    });
    console.log(browser.version(), 'nested', mode, 'passed');
}

function inventory(first, second) {
    const region = tag => h(Suspense, { fallback: 'pending' },
        [first, second].map(value => tag === 'tr'
            ? h('tr', null, h('td', null, value))
            : h(tag, null, value)));
    return h('section', null,
        h('article', null, region('p')),
        h('table', null, h('tbody', null, region('tr'))),
        h('table', null, h('tbody', null, h('tr', null, region('td')))),
        h('select', null, region('option')),
        h('svg', null, region('text')));
}

const selectors = ['article > p', 'table:first-of-type > tbody > tr > td',
    'table:last-of-type > tbody > tr > td', 'select > option', 'svg > text'];
const names = ['Tea & coffee', '<Seasonal></template><b>'];

async function verifyInventory(page, expected) {
    for (const selector of selectors) {
        assert.deepEqual(await page.locator(selector).allTextContents(), expected, selector);
    }
    assert.equal(await page.locator('svg > text').first().evaluate(el => el.namespaceURI),
        'http://www.w3.org/2000/svg');
    assert.equal(await page.locator('template,[data-lume-boundary],b').count(), 0);
    assert.equal(await page.locator('section').textContent(), expected.join('').repeat(5));
}

async function contexts(mode) {
    const first = deferred(), second = deferred();
    const tree = () => inventory(first.promise, second.promise);
    await visit(mode, tree, async (page, chunks) => {
        if (mode === 'direct') {
            await page.locator('svg').waitFor({ state: 'attached' });
            assert.equal(await page.locator('section > [data-lume-boundary]').count(), 3);
            assert.equal(await page.locator('section').textContent(), 'pending'.repeat(5));
        } else {
            assert.equal(chunks.length, 0);
        }
        second.resolve(names[1]);
        first.resolve(names[0]);
        await page.waitForLoadState('load');
        if (mode === 'direct') {
            assert.deepEqual(await page.locator('article > p').allTextContents(), names);
            assert.equal(await page.locator('table td,svg text').count(), 0);
            for (const selector of ['section > tr', 'section > td', 'section > text']) {
                assert.deepEqual(await page.locator(selector).allTextContents(), names, selector);
            }
            // Select parsing differs across engines. Record either observed outcome.
            if (await page.locator('select > option').count()) {
                assert.deepEqual(await page.locator('select > option').allTextContents(), names);
                assert.equal(await page.locator('template').count(), 0);
                console.log('direct select replaced');
            } else {
                assert.equal(await page.locator('select').textContent(), 'pending');
                assert.equal(await page.locator('template[data-lume-chunk="3"]').count(), 1);
                console.log('direct select stuck');
            }
            return;
        }
        await verifyInventory(page, names);
        assert.equal(chunks.length, 1);
        assert.doesNotMatch(chunks[0], /<script|data-lume-/);
    }, { progressive: mode === 'direct' });
    console.log(browser.version(), 'inventory', mode, 'passed');
}

// Reserved marker-like elements must not be mistaken for renderer-owned
// destinations or chunks. These fixtures are deliberate collision probes.
// A template authored by the application is inert: it is not a live swap
// destination. Buffer a component that must produce resolved template HTML.
async function inertTemplate(progressive) {
    const late = deferred();
    const name = '<Seasonal> & tea';
    const mode = progressive ? 'inert-progressive' : 'inert-buffered';
    await visit(mode, () => h('main', null,
        h('template', { id: 'authored' },
            h(Suspense, { fallback: 'waiting' }, h('span', null, late.promise)))
    ), async (page, chunks) => {
        const template = page.locator('#authored');
        if (progressive) {
            await template.waitFor({ state: 'attached' });
            assert.equal(await template.evaluate(el => el.content.textContent), 'waiting');
            assert.equal(chunks.length, 1);
        } else {
            assert.equal(chunks.length, 0);
        }
        late.resolve(name);
        await page.waitForLoadState('load');
        assert.equal(await page.locator('main').textContent(), '');
        assert.equal(await page.locator('template').count(), 1);
        if (progressive) {
            // Characterize an unsupported position, not a successful swap.
            assert.equal(await template.evaluate(el => el.content.textContent), 'waiting');
            assert.equal(await template.evaluate(el => el.content.querySelectorAll('[data-lume-boundary]').length), 1);
            assert.equal(chunks.length, 2);
        } else {
            assert.equal(await template.evaluate(el => el.content.querySelector('span').textContent), name);
            assert.equal(await template.evaluate(el => el.content.querySelectorAll('[data-lume-boundary],script').length), 0);
            assert.equal(chunks.length, 1);
            assert.doesNotMatch(chunks[0], /data-lume-|<script/);
        }
    }, { progressive });
    console.log(browser.version(), mode, 'passed');
}

async function composition() {
    const task = deferred();
    await visit('composition', () => h('main', null,
        h('aside', { 'data-lume-boundary': '0' }, 'unrelated'),
        h('template', { 'data-lume-chunk': '0' }, 'unrelated source'),
        h('article', null, h(Suspense, { fallback: 'wait' }, task.promise)),
        h(Suspense, { fallback: 'loading' },
            Promise.resolve(renderToString(() => h('section', null, task.promise))).then(raw))
    ), async page => {
        assert.equal(await page.locator('article').textContent(), 'wait');
        task.resolve('A&B');
        await page.waitForLoadState('load');
        assert.equal(await page.locator('aside').textContent(), 'unrelated');
        assert.equal(await page.locator('article').textContent(), 'A&B');
        assert.equal(await page.locator('section').textContent(), 'A&B');
        assert.equal(await page.locator('template').count(), 1);
        assert.equal(await page.locator('template').evaluate(el => el.content.textContent), 'unrelated source');
        assert.equal(await page.locator('div[data-lume-boundary]').count(), 0);
    });
    console.log(browser.version(), 'scoped marker and chunk selection, buffered composition passed');
}

async function ambiguous() {
    const task = deferred();
    await visit('ambiguous', () => h('main', null,
        h('div', { 'data-lume-boundary': '0' }, 'unrelated'),
        h('article', null, h(Suspense, { fallback: 'wait' }, task.promise))
    ), async page => {
        assert.equal(await page.locator('article').textContent(), 'wait');
        task.resolve('A&B');
        await page.waitForLoadState('load');
        // Reserved duplicate destination is invalid. Fail closed in the DOM:
        // do not replace unrelated content or leave a generated chunk behind.
        assert.equal(await page.locator('main > div').textContent(), 'unrelated');
        assert.equal(await page.locator('article').textContent(), 'wait');
        assert.equal(await page.locator('template').count(), 0);
    });
    console.log(browser.version(), 'ambiguous reserved destination left unchanged');
}

async function mixed() {
    const first = deferred(), second = deferred();
    await visit('mixed', () => h('main', null,
        h('h1', null, 'Inventory'),
        h(Suspense, { fallback: h('p', null, 'Loading inventory') },
            Promise.resolve(renderToString(() => inventory(first.promise, second.promise))).then(raw))
    ), async (page, chunks) => {
        assert.equal(await page.locator('h1').textContent(), 'Inventory');
        assert.equal(await page.locator('main p').textContent(), 'Loading inventory');
        assert.equal(chunks.length, 1);
        assert.equal(await page.locator('table,svg,select').count(), 0);
        second.resolve(names[1]);
        first.resolve(names[0]);
        await page.waitForLoadState('load');
        await verifyInventory(page, names);
        assert.equal(chunks.length, 2);
        assert.doesNotMatch(chunks[1], /<div data-lume-boundary=/);
    });
    console.log(browser.version(), 'mixed progressive outer and buffered restricted subtree passed');
}

async function nonceAttribute() {
    const task = deferred();
    const nonce = 'test" data-probe="inert';
    await visit('nonce-attribute', () => h('main', null,
        h(Suspense, { fallback: 'wait' }, task.promise)
    ), async page => {
        assert.equal(await page.locator('main').textContent(), 'wait');
        task.resolve('done');
        await page.waitForLoadState('load');
        assert.equal(await page.locator('main').textContent(), 'done');
        assert.deepEqual(await page.locator('script').evaluateAll(nodes => nodes.map(node => node.nonce)),
            [nonce, nonce]);
        assert.equal(await page.locator('script[data-probe]').count(), 0);
    }, { nonce });
    console.log(browser.version(), 'nonce attribute encoding passed');
}

async function noncePolicy(mode, allowed, supplied) {
    const first = deferred(), second = deferred();
    await visit(mode, () => h('main', null,
        h(Suspense, { fallback: 'one' }, first.promise),
        h(Suspense, { fallback: 'two' }, second.promise)
    ), async (page, chunks) => {
        assert.equal(await page.locator('main').textContent(), 'onetwo');
        second.resolve('B');
        first.resolve('A');
        await page.waitForLoadState('load');
        assert.equal(chunks.length, 3);
        assert.deepEqual(await page.locator('script').evaluateAll(nodes => nodes.map(node => node.nonce)),
            [supplied, supplied, supplied]);
        for (const chunk of chunks) assert.match(chunk, new RegExp('<script nonce="' + supplied + '">'));
        if (allowed === supplied) {
            assert.equal(await page.locator('main').textContent(), 'AB');
            assert.equal(await page.locator('template,[data-lume-boundary]').count(), 0);
        } else {
            assert.equal(await page.locator('main').textContent(), 'onetwo');
            assert.equal(await page.locator('template[data-lume-chunk]').count(), 2);
        }
    }, { nonce: supplied, csp: "default-src 'none'; style-src 'none'; script-src 'nonce-" + allowed + "'" });
    console.log(browser.version(), 'nonce policy', mode, 'passed');
}

try {
    await composition();
    await ambiguous();
    await inertTemplate(true);
    await inertTemplate(false);
    await mixed();
    await nonceAttribute();
    await Promise.all([
        noncePolicy('nonce-a', 'nonceA', 'nonceA'),
        noncePolicy('nonce-b', 'nonceB', 'nonceB'),
        noncePolicy('nonce-blocked', 'allowed', 'wrong')
    ]);
    for (const mode of ['direct', 'csp', 'disabled']) await contexts(mode);
    for (const mode of ['child-first', 'parent-first', 'failed', 'disconnect', 'csp', 'disabled']) await nested(mode);
} finally {
    server.close();
    await browser.close();
}
