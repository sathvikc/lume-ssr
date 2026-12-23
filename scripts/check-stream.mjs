// Loopback HTTP. Pass Playwright Core ESM and Chromium paths, or "firefox" second.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { h, renderToStream, renderToString, Suspense } from 'lume-ssr';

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

async function visit(mode, render, inspect) {
    const page = await browser.newPage({ javaScriptEnabled: mode !== 'disabled' });
    page.setDefaultTimeout(8000);
    const errors = [], chunks = [], cancelled = deferred();
    page.on('pageerror', error => errors.push(error.message));
    const path = '/' + mode;
    routes.set(path, async res => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        if (mode === 'csp') res.setHeader('Content-Security-Policy', "script-src 'none'");
        const reader = renderToStream(render).getReader();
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
    const render = mode === 'direct' ? tree : () => renderToString(tree);
    await visit(mode, render, async (page, chunks) => {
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
    });
    console.log(browser.version(), 'inventory', mode, 'passed');
}

// Unsupported inputs. Check the parsed outcome before recommending a recipe.
async function composition() {
    const task = deferred();
    await visit('composition', () => {
        const once = h(Suspense, { fallback: 'wait' }, task.promise);
        return h('main', null,
            h('aside', { 'data-lume-boundary': '0' }, 'unrelated'),
            h('article', null, once, once),
            h(Suspense, { fallback: 'loading' },
                renderToString(() => h('section', null, task.promise))));
    }, async page => {
        assert.equal(await page.locator('article').textContent(), 'waitwait');
        task.resolve('A&B');
        await page.waitForLoadState('load');
        assert.equal(await page.locator('aside').count(), 0);
        assert.equal(await page.locator('article').textContent(), 'waitwait');
        assert.equal(await page.locator('section').count(), 0);
        assert.match(await page.locator('main').textContent(), /<section>A&amp;B<\/section>/);
    });
    console.log(browser.version(), 'reproduced collision, duplicate and escaped markup');
}

try {
    await composition();
    for (const mode of ['direct', 'csp', 'disabled']) await contexts(mode);
    for (const mode of ['child-first', 'parent-first', 'failed', 'disconnect', 'csp', 'disabled']) await nested(mode);
} finally {
    server.close();
    await browser.close();
}
