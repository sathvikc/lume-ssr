// Run in an isolated consumer with the packed renderer and app.mjs.
import assert from 'node:assert/strict';
import { createInventoryHandler } from './app.mjs';

const handle = createInventoryHandler();
const get = path => handle(new Request('http://example.test' + path));
const post = body => handle(new Request('http://example.test/request', {
    method: 'POST', body: new URLSearchParams(body)
}));
const text = async (response, status) => {
    assert.equal(response.status, status);
    assert.match(response.headers.get('content-type'), /^text\/html/);
    assert.match(response.headers.get('content-security-policy'), /script-src 'none'/);
    const html = await response.text();
    assert.doesNotMatch(html, /<script|\[object Promise\]/);
    return html;
};

assert.match(await text(await get('/'), 200), /Tea &amp; coffee/);
assert.match(await text(await get('/?q=gloves'), 200), /1 supply found/);
const probe = '"><span data-inert-probe>Note</span>&';
const escaped = '&quot;&gt;&lt;span data-inert-probe&gt;Note&lt;/span&gt;&amp;';
const search = await text(await get('/?' + new URLSearchParams({ q: probe })), 200);
assert.ok(search.includes(escaped));
assert.doesNotMatch(search, /<span data-inert-probe>/);
assert.match(await text(await get('/request?item=filter'), 200), /value="filter" selected/);

const invalid = await text(await post({ item: 'tea', quantity: '13', note: probe }), 422);
assert.match(invalid, /Only 12 are available/);
assert.match(invalid, /aria-invalid="true" aria-describedby="quantity-error"/);
assert.ok(invalid.includes(escaped));
for (const quantity of ['0', '1.5', '100', '1e1', 'NaN']) {
    assert.match(await text(await post({ item: 'tea', quantity }), 422), /Enter a whole number/);
}
assert.match(await text(await post({ item: 'missing', quantity: '1' }), 422), /Choose a supply/);
assert.match(await text(await post({ item: 'paper', quantity: '1' }), 422), /Choose a supply/);
assert.match(await text(await post([['item', 'tea'], ['item', 'filter'], ['quantity', '1']]), 422), /Choose a supply/);
assert.match(await text(await post([['item', 'tea'], ['quantity', '1'], ['note', 'a'], ['note', 'b']]), 422), /one note/);
assert.match(await text(await post({ item: 'tea', quantity: '1', note: 'x'.repeat(161) }), 422), /160 characters/);
assert.equal((await handle(new Request('http://example.test/request', { method: 'POST', body: 'x' }))).status, 415);
assert.equal((await post({ item: 'tea', quantity: '1', note: 'x'.repeat(4100) })).status, 413);

const result = await post({ item: 'tea', quantity: '2', note: probe });
assert.equal(result.status, 303);
assert.equal(result.headers.get('location'), '/receipt/1');
assert.equal(await result.text(), '');
const receipt = await text(await get(result.headers.get('location')), 200);
assert.match(receipt, /Request #1/);
assert.ok(receipt.includes(escaped));
assert.doesNotMatch(receipt, /<span data-inert-probe>/);
assert.equal(await text(await get('/receipt/1'), 200), receipt);
assert.equal((await get('/receipt/2')).status, 404);
assert.equal((await get('/missing')).status, 404);
const method = await handle(new Request('http://example.test/request', { method: 'PUT' }));
assert.equal(method.status, 405);
assert.equal(method.headers.get('allow'), 'GET, HEAD, POST');
for (const path of ['/', '/request?item=tea', '/receipt/1', '/missing', '/styles.css']) {
    const [withBody, head] = await Promise.all([
        get(path), handle(new Request('http://example.test' + path, { method: 'HEAD' }))
    ]);
    assert.equal(head.status, withBody.status);
    assert.deepEqual([...head.headers], [...withBody.headers]);
    assert.equal(await head.text(), '');
}

console.log('Inventory Fetch handler passed GET/search, validation, escaping, POST/303/receipt and error statuses.');

// Also exercise the actual Node adapter on every supported Node version.
// Bun and Deno run the same Fetch handler assertions above; their native
// server lifecycle is covered separately by the portability fixture.
if (!globalThis.Bun && !globalThis.Deno) {
    const { once } = await import('node:events');
    const { createConnection } = await import('node:net');
    const { startInventoryServer } = await import('./server.mjs');
    const { server, origin } = await startInventoryServer();
    try {
        assert.match(await text(await fetch(origin + '/?q=coffee'), 200), /1 supply found/);
        const sent = await fetch(origin + '/request', {
            method: 'POST', body: new URLSearchParams({ item: 'tea', quantity: '2', note: probe }),
            redirect: 'manual'
        });
        assert.equal(sent.status, 303);
        assert.equal(sent.headers.get('location'), '/receipt/1');
        assert.ok((await text(await fetch(origin + sent.headers.get('location')), 200)).includes(escaped));
        const head = await fetch(origin + '/request', { method: 'HEAD' });
        assert.equal(head.status, 200);
        assert.equal(await head.text(), '');

        // Fetch intentionally prevents these methods from being sent. Use
        // raw loopback HTTP to check the real Node adapter/parser boundary.
        const port = Number(new URL(origin).port);
        const raw = (method, target) => new Promise((resolve, reject) => {
            let data = '';
            const socket = createConnection(port, '127.0.0.1', () => {
                socket.write(method + ' ' + target + ' HTTP/1.1\r\nHost: 127.0.0.1:' + port +
                    '\r\nConnection: close\r\n\r\n');
            });
            socket.on('data', chunk => { data += chunk; });
            socket.on('end', () => resolve(data));
            socket.on('error', reject);
            socket.setTimeout(5000, () => socket.destroy(new Error('Raw HTTP request timed out')));
        });
        assert.match(await raw('TRACE', '/request'), /^HTTP\/1\.1 501 /);
        assert.match(await raw('CONNECT', '127.0.0.1:8000'), /^HTTP\/1\.1 501 /);
        // The Node HTTP parser can reject TRACK before the adapter sees it.
        assert.match(await raw('TRACK', '/request'), /^HTTP\/1\.1 (400|501) /);
    } finally {
        const closed = once(server, 'close');
        server.close();
        server.closeAllConnections();
        await closed;
    }
    console.log('Inventory Node HTTP adapter passed search, actual POST/303, receipt, HEAD and raw unsupported methods.');
}
