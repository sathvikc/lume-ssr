// Run against a loopback HTTP stream. Pass Playwright Core ESM and Chromium paths.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { h, renderToStream, Suspense } from 'lume-ssr';

const { chromium } = await import(process.argv[2] || 'playwright-core');
const browser = await chromium.launch({
    executablePath: process.argv[3], headless: true, chromiumSandbox: true
});

function deferred() {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}

let serve;
const server = createServer((req, res) => {
    if (req.url !== '/') return res.writeHead(404).end();
    serve(res).catch(error => res.destroy(error));
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const url = 'http://127.0.0.1:' + server.address().port;

async function check(mode) {
    const parent = deferred(), child = deferred(), cancelled = deferred();
    const page = await browser.newPage({ javaScriptEnabled: mode !== 'disabled' });
    page.setDefaultTimeout(5000);
    const errors = [], chunks = [];
    page.on('pageerror', error => errors.push(error.message));
    serve = async res => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        if (mode === 'csp') res.setHeader('Content-Security-Policy', "script-src 'none'");
        const stream = renderToStream(() => {
            if (mode === 'table') {
                return h('main', null, h('table', null, h('tbody', null,
                    h(Suspense, { fallback: 'parent' }, h('tr', null, h('td', null, parent.promise))))));
            }
            return h('main', null,
                h(Suspense, { fallback: 'parent', onError: () => 'recovered' },
                    h('section', null, h(Suspense, { fallback: 'child' }, child.promise), '/', parent.promise))
            );
        });
        const reader = stream.getReader();
        res.on('close', () => reader.cancel().then(cancelled.resolve, cancelled.reject));
        while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            chunks.push(new TextDecoder().decode(value));
            res.write(value);
        }
        res.end();
    };

    try {
        await page.goto(url, { waitUntil: 'commit' });
        const main = page.locator('main');
        assert.equal(await main.textContent(), 'parent');
        assert.equal(chunks.length, 1);
        if (mode === 'disconnect') {
            await page.close();
            const timeout = setTimeout(() => cancelled.reject(new Error('HTTP disconnect missing')), 5000);
            try {
                await cancelled.promise;
            } finally {
                clearTimeout(timeout);
            }
            child.reject('unused');
            parent.reject('unused');
            await new Promise(resolve => setImmediate(resolve));
            assert.equal(chunks.length, 1);
            console.log(browser.version(), 'disconnect forwarded to reader.cancel()');
            return;
        }
        if (mode === 'table') {
            // Characterize the current limitation. HTML foster parenting
            // moves the temporary div before the table, taking the swap with it.
            assert.equal(await page.locator('main > [data-lume-boundary]').count(), 1);
            parent.resolve('done');
            await page.waitForLoadState('load');
            assert.equal(await page.locator('tbody tr').count(), 0);
            assert.equal(await page.locator('main > tr').textContent(), 'done');
            console.log(browser.version(), 'reproduced misplaced row');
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
            } else {
                assert.equal(await main.innerHTML(), '<section>done/done</section>');
                assert.equal(await page.locator('template[data-lume-chunk]').count(), 0);
            }
        }
        assert.deepEqual(errors, []);
        console.log(browser.version(), mode, 'passed');
    } finally {
        if (!page.isClosed()) await page.close();
    }
}

try {
    for (const mode of ['child-first', 'parent-first', 'failed', 'disconnect', 'csp', 'disabled', 'table']) await check(mode);
} finally {
    server.close();
    await browser.close();
}
