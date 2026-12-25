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
    javaScriptEnabled = mode !== 'disabled', expectedRefusal, expectScriptBlocked = false
} = {}) {
    const page = await browser.newPage({ javaScriptEnabled });
    const blocked = [];
    await page.context().route('**/*', route => {
        if (new URL(route.request().url()).origin === url) return route.continue();
        blocked.push(route.request().url());
        return route.abort();
    });
    page.setDefaultTimeout(8000);
    const errors = [], chunks = [], cancelled = deferred(), failures = [], policyMessages = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
        if (message.type() === 'error' && /Content[- ]Security[- ]Policy|\bCSP\b/i.test(message.text()) &&
            /script-src|inline script/i.test(message.text())) policyMessages.push(message.text());
    });
    // A refused reader can already be errored when the fixture socket closes.
    // Only the explicit disconnect case awaits this, but all failures are observed.
    cancelled.promise.catch(() => {});
    const path = '/' + mode;
    routes.set(path, async res => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        if (csp) res.setHeader('Content-Security-Policy', csp);
        let reader;
        try {
            reader = renderToStream(render, {}, { progressive, nonce }).getReader();
            // Commit the navigation even when the renderer is waiting for every row.
            // For expected refusals, first read before committing headers.
            res.on('close', () => reader.cancel().then(cancelled.resolve, cancelled.reject));
            let part = expectedRefusal ? await reader.read() : undefined;
            if (res.destroyed) return;
            res.write('<!doctype html><title>Inventory</title>');
            while (true) {
                const { value, done } = part ?? await reader.read();
                part = undefined;
                if (done) break;
                chunks.push(new TextDecoder().decode(value));
                // These are small, bounded fixture chunks. No production backpressure claim.
                if (res.destroyed) break;
                res.write(value);
            }
            res.end();
        } catch (error) {
            failures.push(error);
            if (!res.headersSent) res.writeHead(500).end('Rendering refused');
            else res.destroy(error);
        }
    });
    try {
        const response = await page.goto(url + path, { waitUntil: 'commit' });
        assert.equal(response.status(), expectedRefusal ? 500 : 200);
        await inspect(page, chunks, cancelled, failures);
        if (expectedRefusal) {
            assert.equal(failures.length, 1);
            assert.match(failures[0].message, expectedRefusal);
            assert.deepEqual(chunks, []);
        } else assert.deepEqual(failures, []);
        assert.deepEqual(errors, []);
        assert.deepEqual(blocked, []);
        if (expectScriptBlocked) assert(policyMessages.length > 0, 'expected CSP script refusal');
        else assert.deepEqual(policyMessages, []);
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
        await main.waitFor({ state: 'attached' });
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
            await page.locator('section').waitFor({ state: 'attached' });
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
    }, { expectScriptBlocked: mode === 'csp' });
    console.log(browser.version(), 'nested', mode, 'passed');
}

// Keep stable form state outside replaceable regions. A fallback can itself
// contain boundaries, including one introduced by an earlier fallback swap.
async function fallbackRetirement(childFirst) {
    const parent = deferred(), child = deferred(), grandchild = deferred(), sibling = deferred();
    const recovery = deferred(), recoveryStarted = deferred();
    let retiredRecoveryCalls = 0;
    const nonce = childFirst ? 'retireChild' : 'retireParent';
    const mode = childFirst ? 'retire-child-first' : 'retire-parent-first';
    const value = '<edited> & untouched';
    await visit(mode, () => h('main', null,
        h('label', { htmlFor: 'outside' }, 'Outside'),
        h('input', { id: 'outside', value: 'initial' }),
        h('section', { id: 'parent' },
            h(Suspense, {
                fallback: h('article', null,
                    h(Suspense, {
                        fallback: h('p', { id: 'child-wait' }, 'child waiting'),
                        onError: () => { retiredRecoveryCalls++; return 'unexpected'; }
                    }, h('div', null, h(Suspense, {
                        fallback: h('p', { id: 'grandchild-wait' }, 'grandchild waiting'),
                        onError: () => { retiredRecoveryCalls++; return 'unexpected'; }
                    }, grandchild.promise), child.promise))),
                onError: () => { recoveryStarted.resolve(); return recovery.promise; }
            }, parent.promise)),
        h('section', { id: 'sibling' },
            h(Suspense, { fallback: 'sibling waiting' }, sibling.promise))
    ), async (page, chunks) => {
        await page.locator('#child-wait').waitFor();
        const input = page.locator('#outside'), handle = await input.elementHandle();
        await input.fill(value);
        await input.focus();
        if (childFirst) {
            child.resolve('child ready');
            await page.locator('#grandchild-wait').waitFor();
            assert.equal(await page.locator('#child-wait').count(), 0);
            assert.equal(chunks.length, 2);
        }
        parent.reject(new Error('parent failed'));
        const timeout = setTimeout(() => recoveryStarted.reject(Error('missing parent recovery')), 8000);
        try { await recoveryStarted.promise; }
        finally { clearTimeout(timeout); }
        sibling.resolve('sibling ready');
        await page.waitForFunction(() => document.querySelector('#sibling')?.textContent === 'sibling ready');
        assert.equal(chunks.length, childFirst ? 3 : 2);
        // The parent is still pending while a sibling has visibly completed.
        assert.equal(await page.locator(childFirst ? '#grandchild-wait' : '#child-wait').count(), 1);
        recovery.resolve(h('p', { id: 'parent-recovered' }, 'parent recovered'));
        await page.locator('#parent-recovered').waitFor();
        await page.waitForLoadState('load');
        // These promises never settled before the stream closed. Their
        // subsequent failure must not send another chunk or run recovery.
        if (!childFirst) child.reject('discarded child');
        grandchild.reject('discarded grandchild');
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(retiredRecoveryCalls, 0);
        assert.equal(chunks.length, childFirst ? 4 : 3);
        assert.equal(await page.locator('#parent').textContent(), 'parent recovered');
        assert.equal(await page.locator('#sibling').textContent(), 'sibling ready');
        assert.equal(await page.locator('template,[data-lume-boundary]').count(), 0);
        assert.equal(await input.inputValue(), value);
        assert(await handle.evaluate(node => node.isConnected && node === document.activeElement));
        assert.deepEqual(await page.locator('script').evaluateAll(nodes => nodes.map(node => node.nonce)),
            Array(chunks.length).fill(nonce));
    }, { nonce, csp: "default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-" + nonce + "'" });
    console.log(browser.version(), mode, 'late async recovery, independent sibling and stable input passed');
}

// Without recovery, a failed visible boundary keeps its fallback; a
// still-live descendant of that fallback can finish normally.
async function retainedFallback() {
    const parent = deferred(), child = deferred();
    const expected = new Error('expected parent failure');
    const logged = deferred();
    const previous = console.error;
    console.error = (...args) => {
        if (args[1] === expected) logged.resolve(args[0]);
        else previous(...args);
    };
    try {
        await visit('retained-fallback', () => h('main', null,
            h(Suspense, { fallback: h('section', { id: 'kept' },
                h(Suspense, { fallback: 'waiting' }, child.promise)) }, parent.promise)
        ), async (page, chunks) => {
            await page.locator('#kept').waitFor();
            parent.reject(expected);
            const timeout = setTimeout(() => logged.reject(Error('missing boundary failure log')), 8000);
            try { assert.match(await logged.promise, /fallback left in place/); }
            finally { clearTimeout(timeout); }
            child.resolve('child ready');
            await page.waitForLoadState('load');
            assert.equal(await page.locator('#kept').textContent(), 'child ready');
            assert.equal(await page.locator('[data-lume-boundary]').count(), 1);
            assert.equal(await page.locator('template[data-lume-chunk]').count(), 0);
            assert.equal(chunks.length, 2);
        });
    } finally {
        console.error = previous;
    }
    console.log(browser.version(), 'failed parent retains fallback and live descendant finishes');
}

function inventory(first, second, includeSelect = true) {
    const region = tag => h(Suspense, { fallback: 'pending' },
        [first, second].map(value => tag === 'tr'
            ? h('tr', null, h('td', null, value))
            : h(tag, null, value)));
    return h('section', null,
        h('article', null, region('p')),
        h('table', null, h('tbody', null, region('tr'))),
        h('table', null, h('tbody', null, h('tr', null, region('td')))),
        includeSelect ? h('select', null, region('option')) : null,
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
    const tree = () => inventory(first.promise, second.promise, mode !== 'direct');
    await visit(mode, tree, async (page, chunks) => {
        if (mode === 'direct') {
            await page.locator('svg').waitFor({ state: 'attached' });
            assert.equal(await page.locator('section > [data-lume-boundary]').count(), 3);
            assert.equal(await page.locator('section').textContent(), 'pending'.repeat(4));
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
            assert.equal(await page.locator('template').count(), 0);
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
        if (progressive) {
            assert.equal(await page.locator('body').textContent(), 'Rendering refused');
            assert.equal(await page.locator('template,[data-lume-boundary],script').count(), 0);
            late.resolve(name);
        } else {
            assert.equal(chunks.length, 0);
            late.resolve(name);
            await page.waitForLoadState('load');
            const template = page.locator('#authored');
            assert.equal(await template.evaluate(el => el.content.querySelector('span').textContent), name);
            assert.equal(await template.evaluate(el => el.content.querySelectorAll('[data-lume-boundary],script').length), 0);
            assert.equal(chunks.length, 1);
            assert.doesNotMatch(chunks[0], /data-lume-|<script/);
        }
    }, { progressive, expectedRefusal: progressive ? /Suspense cannot be rendered inside <template>/ : undefined });
    console.log(browser.version(), mode, 'passed');
}

// The current renderer intentionally refuses these contexts before writing
// any renderer output. Assert real HTTP status/DOM, not a socket reset.
async function guardedContexts() {
    const tags = ['select', 'option', 'optgroup', 'textarea', 'title', 'script', 'style',
        'template', 'iframe', 'xmp', 'noembed', 'noframes', 'noscript', 'plaintext'];
    for (const tag of tags) {
        const task = deferred();
        await visit('guard-' + tag, () =>
            h(tag, null, h(Suspense, { fallback: 'wait' }, task.promise)),
        async page => {
            assert.equal(await page.locator('body').textContent(), 'Rendering refused');
            assert.equal(await page.locator('script,template,[data-lume-boundary]').count(), 0);
            task.resolve('done');
        }, { expectedRefusal: new RegExp('Suspense cannot be rendered inside <' + tag + '>') });
    }
    const task = deferred();
    await visit('guard-joined', () => {
        const boundary = h(Suspense, { fallback: 'wait' }, task.promise);
        return h('select', null, Promise.resolve([boundary]));
    }, async page => {
        assert.equal(await page.locator('body').textContent(), 'Rendering refused');
        task.resolve('done');
    }, { expectedRefusal: /Suspense cannot be rendered inside <select>/ });
    console.log(browser.version(), '14 restricted contexts and joined async child rejected before output');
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
        if (allowed === supplied) {
            await page.waitForFunction(() => document.querySelector('main')?.textContent === 'oneB');
            assert.equal(chunks.length, 2);
        }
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
    }, { nonce: supplied, expectScriptBlocked: allowed !== supplied, csp: "default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-" + allowed + "'" });
    console.log(browser.version(), 'nonce policy', mode, 'passed');
}

// Valid buffered markup can become malformed when the temporary div is
// inserted directly into a paragraph or foreign-content element. These are
// intentionally unsupported positions, not a proposed rendering strategy.
async function directStructuredControls() {
    const value = '5';
    const task = deferred();
    const tree = () => h('main', null,
        h('p', { id: 'paragraph' }, 'Before ', h(Suspense, { fallback: 'waiting' }, task.promise), ' after'),
        h('math', null, h('mfrac', null,
            h('mn', null, '8'), h(Suspense, { fallback: 'waiting' }, h('mn', null, task.promise)))),
        h('ul', { id: 'list' }, h(Suspense, { fallback: 'waiting' }, h('li', null, task.promise))));
    await visit('structured-direct-controls', tree, async (page, chunks) => {
        await page.locator('#list [data-lume-boundary]').waitFor({ state: 'attached' });
        assert.equal(await page.locator('#paragraph [data-lume-boundary]').count(), 0);
        assert.equal(await page.locator('math [data-lume-boundary]').count(), 0);
        // The list's temporary div survives parsing but is not a valid list child.
        assert.equal(await page.locator('#list > div').count(), 1);
        task.resolve(value);
        await page.waitForLoadState('load');
        assert.equal(await page.locator('#paragraph').textContent(), 'Before ');
        assert.equal(await page.locator('math mfrac > mn').count(), 1);
        assert.equal(await page.locator('main > mn').evaluate(node => node.namespaceURI), 'http://www.w3.org/1999/xhtml');
        assert.equal(await page.locator('#list > li').textContent(), value);
        assert.equal(chunks.length, 4);
        assert.equal(await page.locator('template[data-lume-chunk],[data-lume-boundary]').count(), 0);
    });
    await visit('structured-buffered-controls', tree, async (page, chunks) => {
        await page.waitForLoadState('load');
        assert.equal(await page.locator('#paragraph').textContent(), 'Before 5 after');
        assert.deepEqual(await page.locator('math mfrac > mn').allTextContents(), ['8', value]);
        assert.equal(await page.locator('math mfrac > mn').last().evaluate(node => node.namespaceURI), 'http://www.w3.org/1998/Math/MathML');
        assert.equal(await page.locator('#list > li').textContent(), value);
        assert.equal(chunks.length, 1);
        assert.doesNotMatch(chunks[0], /data-lume-|<script/);
    }, { progressive: false, javaScriptEnabled: false, csp: "script-src 'none'" });
    console.log(browser.version(), 'direct paragraph/MathML relocation and invalid transient list child versus valid buffered controls');
}

// Optional typed fixture compiled from examples/foreign-content/streamed.tsx
// in the isolated consumer. Compare fully parsed DOM, including namespaces.
async function structured(Dashboard) {
    const firstValue = 'Ready <sample> & tea', secondValue = '13';
    const nonce = 'structuredFixture';
    const expectedParents = ['cell-a', 'cell-b', 'item-a', 'item-b', 'summary',
        'graph', 'equation', 'svg-html', 'math-html'];
    const html = 'http://www.w3.org/1999/xhtml';
    const svg = 'http://www.w3.org/2000/svg';
    const math = 'http://www.w3.org/1998/Math/MathML';
    const snapshot = page => page.locator('#dashboard').evaluate(root => {
        const read = node => node.nodeType === 3 ? node.data : [
            node.namespaceURI, node.localName,
            [...node.attributes].map(attr => [attr.namespaceURI, attr.name, attr.value]),
            [...node.childNodes].map(read)
        ];
        return read(root);
    });
    async function shape(page) {
        assert.deepEqual(await page.locator('#stock tbody > tr').allTextContents(),
            ['Tea' + firstValue, 'Coffee' + secondValue]);
        assert.deepEqual(await page.locator('#tasks > li').allTextContents(), [firstValue, secondValue]);
        assert.equal(await page.locator('#summary > p').textContent(), firstValue);
        for (const [selector, namespace] of [['#graph svg > text', svg], ['#graph svg > rect', svg],
            ['#equation math > mfrac > mn', math], ['foreignObject #svg-html strong', html],
            ['annotation-xml #math-html strong', html]]) {
            assert.equal(await page.locator(selector).first().evaluate(el => el.namespaceURI), namespace);
        }
        assert.equal(await page.locator('#dashboard b, #dashboard sample').count(), 0);
    }
    let reference;
    await visit('structured-resolved', () => Dashboard({ first: firstValue, second: secondValue }),
        async (page, chunks) => {
            await page.waitForLoadState('load');
            await shape(page);
            reference = await snapshot(page);
            assert.equal(chunks.length, 1);
            assert.doesNotMatch(chunks[0], /data-lume-|<script/);
        });
    for (const mode of ['progressive', 'blocked', 'disabled', 'buffered']) {
        const first = deferred(), second = deferred();
        await visit('structured-' + mode, () => Dashboard({ first: first.promise, second: second.promise }),
            async (page, chunks) => {
                if (mode !== 'buffered') {
                    await page.locator('#dashboard').waitFor({ state: 'attached' });
                    const parents = await page.locator('[data-lume-boundary]').evaluateAll(
                        nodes => nodes.map(node => node.parentElement.id));
                    assert.deepEqual(parents, expectedParents);
                    assert.equal(await page.locator('[data-lume-boundary]').count(), 9);
                    assert.equal(await page.locator('#stock tbody > tr').count(), 2);
                    assert.equal(await page.locator('#tasks > li').count(), 2);
                    assert.equal(await page.locator('#svg-html').evaluate(el => el.namespaceURI), html);
                    assert.equal(await page.locator('#math-html').evaluate(el => el.namespaceURI), html);
                }
                second.resolve(secondValue);
                if (mode === 'progressive') {
                    await page.waitForFunction(() =>
                        ['cell-b', 'item-b', 'equation', 'math-html'].every(id =>
                            !document.getElementById(id).querySelector('[data-lume-boundary]')));
                    assert.equal(await page.locator('[data-lume-boundary]').count(), 5);
                    assert.equal(chunks.length, 5);
                }
                first.resolve(firstValue);
                await page.waitForLoadState('load');
                if (mode === 'blocked' || mode === 'disabled') {
                    assert.equal(await page.locator('[data-lume-boundary]').count(), 9);
                    assert.equal(await page.locator('template[data-lume-chunk]').count(), 9);
                } else {
                    await shape(page);
                    assert.deepEqual(await snapshot(page), reference);
                    assert.equal(await page.locator('[data-lume-boundary],template[data-lume-chunk]').count(), 0);
                    if (mode === 'buffered') assert.equal(await page.locator('script').count(), 0);
                }
                assert.equal(chunks.length, mode === 'buffered' ? 1 : 10);
            }, { progressive: mode !== 'buffered', nonce,
                javaScriptEnabled: mode !== 'buffered' && mode !== 'disabled',
                expectScriptBlocked: mode === 'blocked',
                csp: "default-src 'none'; style-src 'unsafe-inline'; script-src " +
                    (mode === 'progressive' || mode === 'disabled' ? "'nonce-" + nonce + "'" : "'none'") });
    }
    console.log(browser.version(), 'typed structured dashboard: exact DOM and namespace parity, out-of-order, blocked and buffered controls passed');
}

try {
    await composition();
    await ambiguous();
    await guardedContexts();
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
    await fallbackRetirement(true);
    await fallbackRetirement(false);
    await retainedFallback();
    await directStructuredControls();
    if (process.argv[4]) await structured((await import(process.argv[4])).Dashboard);
} finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await browser.close();
}
