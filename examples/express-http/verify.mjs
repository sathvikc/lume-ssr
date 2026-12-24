import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import express from 'express';
import { renderToStream } from 'lume-ssr';
import { createApp } from './build/app.js';

const gates = new Map();
const signals = new Map();
const cancelled = new Map();
let loads = 0;
let prepared = 0;
const app = createApp({
    prepare(queue) {
        prepared++;
        if (queue === 'early') return Promise.reject(new Error('Internal metadata failure'));
        return queue;
    },
    load(queue, signal) {
        loads++;
        signals.set(queue, signal);
        if (queue.startsWith('plain')) return Promise.resolve([{ label: '<ticket> & done', count: 8 }]);
        let resolve, reject;
        const result = new Promise((yes, no) => { resolve = yes; reject = no; });
        const cancel = () => {
            cancelled.set(queue, signal.reason);
            reject(signal.reason);
        };
        signal.addEventListener('abort', cancel, { once: true });
        gates.set(queue, { resolve, reject });
        return result.finally(() => signal.removeEventListener('abort', cancel));
    },
    recover(error) {
        if (error.message === 'fatal') throw error;
        return 'Unable to load counts.';
    }
});
app.set('env', 'test'); // Intentional late error shouldn't print a stack in the test.
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const get = (path, options = {}) => fetch(origin + path, { signal: AbortSignal.timeout(5000), ...options });
const route = (path, queue) => path + '?queue=' + encodeURIComponent(queue);
const rows = label => [{ label, count: 3 }];

async function shell(response) {
    const reader = response.body.getReader();
    let html = '';
    const decoder = new TextDecoder();
    while (!html.includes('</script>')) {
        const part = await reader.read();
        assert(!part.done, 'stream ended before shell');
        html += decoder.decode(part.value, { stream: true });
    }
    assert.match(html, /Loading counts…/);
    assert.doesNotMatch(html, /data-lume-chunk="0"/);
    return { reader, html };
}
async function finish(reader) {
    const decoder = new TextDecoder();
    let html = '';
    for (;;) {
        const part = await reader.read();
        if (part.done) break;
        html += decoder.decode(part.value, { stream: true });
    }
    return html + decoder.decode();
}
function nonce(response) {
    const found = /script-src 'nonce-([^']+)'/.exec(response.headers.get('content-security-policy'));
    assert(found, 'missing CSP nonce');
    return found[1];
}
function expectNonce(html, value, scripts) {
    const tags = [...html.matchAll(/<script nonce="([^"]+)">/g)].map(match => match[1]);
    assert.deepEqual(tags, Array(scripts).fill(value));
}
async function waitForAbort(queue) {
    const signal = signals.get(queue);
    if (!signal.aborted) await once(signal, 'abort', { signal: AbortSignal.timeout(5000) });
    assert.equal(cancelled.get(queue), signal.reason);
}

try {
    // HEAD handling is application-owned; no eager rendering or database work.
    for (const path of ['/buffered', '/report']) {
        const head = await get(path, { method: 'HEAD' });
        assert.equal(head.status, 200);
        assert.match(head.headers.get('content-type'), /^text\/html/);
        assert.equal(await head.text(), '');
        assert.equal(head.headers.get('content-length'), null);
    }
    assert.equal(loads, 0);
    assert.equal(prepared, 0);
    const invalid = await get('/buffered?queue=a&queue=b');
    assert.equal(invalid.status, 400);
    assert.equal(await invalid.text(), 'Invalid queue');
    assert.equal(loads, 0);
    assert.equal(prepared, 0);

    // A hand-written expected HTML document is independent of the renderer.
    const queue = 'plain <script> & "test"';
    const escaped = 'plain &lt;script&gt; &amp; &quot;test&quot;';
    const buffered = await get(route('/buffered', queue));
    const html = await buffered.text();
    const expected = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escaped}</title>
  </head>
  <body>
    <main><h1>${escaped}</h1><ul><li>&lt;ticket&gt; &amp; done: 8</li></ul><p><a href="/buffered">Read without scripts</a> · <a href="/report">Stream counts</a></p></main>
${'    '}
  </body>
</html>`;
    assert.equal(buffered.status, 200);
    assert.equal(buffered.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.equal(buffered.headers.get('cache-control'), 'no-store');
    assert.equal(buffered.headers.get('content-security-policy'), "default-src 'none'; script-src 'none'");
    assert.equal(Number(buffered.headers.get('content-length')), Buffer.byteLength(html));
    assert.equal(html, expected);
    assert.doesNotMatch(html, /<script|data-lume-boundary/);
    assert.equal(signals.get(queue).aborted, false);
    console.log('Buffered: 200, exact escaped document, script-src none, length set by Express.');

    // Shell first and concurrent requests: settle B before A.
    const [a, b] = await Promise.all([get(route('/report', 'alpha')), get(route('/report', 'beta'))]);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.equal(a.headers.get('content-length'), null);
    assert.equal(b.headers.get('content-length'), null);
    const [sa, sb] = await Promise.all([shell(a), shell(b)]);
    const [na, nb] = [nonce(a), nonce(b)];
    assert.notEqual(na, nb);
    assert.match(sa.html, /<h1>alpha<\/h1>/);
    assert.doesNotMatch(sa.html, /beta|Results/);
    assert.match(sb.html, /<h1>beta<\/h1>/);
    assert.doesNotMatch(sb.html, /alpha|Results/);
    gates.get('beta').resolve(rows('Results B <yes>'));
    const beta = await finish(sb.reader);
    assert.match(beta, /<template data-lume-chunk="0"><ul><li>Results B &lt;yes&gt;: 3<\/li><\/ul>/);
    assert.doesNotMatch(beta, /Results A/);
    assert.equal(signals.get('beta').aborted, false);
    gates.get('alpha').resolve(rows('Results A & go'));
    const alpha = await finish(sa.reader);
    assert.match(alpha, /<template data-lume-chunk="0"><ul><li>Results A &amp; go: 3<\/li><\/ul>/);
    assert.doesNotMatch(alpha, /Results B/);
    assert.equal(signals.get('alpha').aborted, false);
    expectNonce(sa.html + alpha, na, 2);
    expectNonce(sb.html + beta, nb, 2);
    console.log('Streamed: 200, two shells before data, isolated nonce + escaped swaps.');

    // A single large chunk crosses the local writable buffer, without assuming
    // a one-to-one correspondence between renderer and transport chunks.
    const large = await get(route('/report', 'large'));
    const sg = await shell(large);
    const text = 'A'.repeat(256 * 1024);
    gates.get('large').resolve(rows(text));
    const big = await finish(sg.reader);
    assert.ok(big.includes('<li>' + text + ': 3</li>'));
    expectNonce(sg.html + big, nonce(large), 2);
    assert.equal(signals.get('large').aborted, false);
    console.log('Large swap: 256 KiB text received intact.');

    // Metadata failure before the first chunk: ordinary Express error response.
    const early = await get(route('/report', 'early'));
    assert.equal(early.status, 500);
    assert.equal(await early.text(), 'Unable to render report.');
    assert.equal(early.headers.get('content-security-policy'), null);
    await waitForAbort('early');
    console.log('Before shell failure: 500, no partial HTML, pending data canceled.');

    // A recoverable late error remains a complete response.
    const recovered = await get(route('/report', 'recover'));
    const sr = await shell(recovered);
    gates.get('recover').reject(new Error('internal'));
    const replacement = await finish(sr.reader);
    assert.match(replacement, /<template data-lume-chunk="0">Unable to load counts.<\/template>/);
    assert.doesNotMatch(replacement, /internal/);
    expectNonce(sr.html + replacement, nonce(recovered), 2);
    assert.equal(signals.get('recover').aborted, false);
    console.log('Boundary recovery: 200, safe replacement, no internal details.');

    // A failed recovery after headers have been sent terminates the response;
    // it cannot be replaced by a second status code.
    const late = await get(route('/report', 'late'));
    const sl = await shell(late);
    gates.get('late').reject(new Error('fatal'));
    await assert.rejects(finish(sl.reader), TypeError);
    assert.equal(late.status, 200);
    assert.equal(signals.get('late').aborted, true);
    console.log('After shell failure: client observed 200 then rejected body read.');

    // Cancel the actual HTTP client after it receives the shell.
    const abandoned = await get(route('/report', 'abandoned'));
    const sd = await shell(abandoned);
    await sd.reader.cancel();
    await waitForAbort('abandoned');
    console.log('Disconnect: server-side signal observed and application wait canceled.');

    assert.equal((await get('/empty')).status, 204);
    assert.equal(await (await get('/empty')).text(), '');
    assert.equal((await get('/unknown')).status, 404);
    const again = await get(route('/buffered', 'plain again'));
    assert.equal(again.status, 200);
    assert.match(await again.text(), /&lt;ticket&gt; &amp; done/);
    console.log('HEAD skips work; invalid query 400; empty 204; unknown 404; subsequent request healthy.');
} finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}


// Verify the adapter decision against an intentionally failing native pipe.
const native = express();
native.set('env', 'test');
let failedResponse;
native.get('/before-shell', async (_req, res) => {
    await pipeline(Readable.fromWeb(renderToStream(() => Promise.reject(new Error('No shell')))), res);
});
native.use((error, _req, res, next) => {
    failedResponse = { sent: res.headersSent, destroyed: res.destroyed };
    if (!res.destroyed) next(error);
});
const baseline = native.listen(0, '127.0.0.1');
await once(baseline, 'listening');
try {
    await assert.rejects(fetch('http://127.0.0.1:' + baseline.address().port + '/before-shell', {
        signal: AbortSignal.timeout(5000)
    }), TypeError);
    assert.deepEqual(failedResponse, { sent: false, destroyed: true });
    console.log('Native pipeline control: a pre-shell rejection destroyed the unsent response.');
} finally {
    baseline.closeAllConnections();
    await new Promise((resolve, reject) => baseline.close(error => error ? reject(error) : resolve()));
}
