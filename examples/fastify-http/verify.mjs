import assert from 'node:assert/strict';
import { get } from 'node:http';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { createApp } from './build/app.js';
import { h, htmlResponse, Suspense } from 'lume-ssr';

const gates = new Map(), signals = new Map(), aborted = new Map(), errors = [];
let prepares = 0, loads = 0;
function gate(label, side, signal) {
    const key = label + ':' + side;
    return new Promise((resolve, reject) => {
        const stop = () => { aborted.set(key, signal.reason); reject(signal.reason); };
        if (signal.aborted) return stop();
        signal.addEventListener('abort', stop, { once: true });
        gates.set(key, {
            resolve(value) { signal.removeEventListener('abort', stop); resolve(value); },
            reject(error) { signal.removeEventListener('abort', stop); reject(error); }
        });
    });
}
const app = createApp({
    prepare(label) {
        prepares++;
        return label === 'early' ? Promise.reject(new Error('private metadata failure')) : label;
    },
    load(label, side, signal) {
        loads++;
        signals.set(label, signal);
        if (label === 'plain' || label === 'healthy') return Promise.resolve('<ready> & done');
        return gate(label, side, signal);
    },
    recover(error) {
        if (error.message === 'fatal') throw error;
        return 'Unable to load counts.';
    }
});
app.addHook('onError', (_request, _reply, error, done) => { errors.push(error.message); done(); });

// Native Response status/headers are extracted after onSend. Observe both
// hook-visible metadata and actual wire metadata without changing either.
let hook, nativeSignal, nativeClosed;
app.addHook('onSend', (request, reply, payload, done) => {
    if (request.url === '/native-status') hook = [reply.statusCode, reply.getHeader('x-probe'), payload.status];
    done();
});
app.get('/native-status', (_request, reply) =>
    reply.send(htmlResponse(() => h('p', null, 'created'), { status: 201, headers: { 'x-probe': 'value' } })));
app.get('/native-disconnect', (request, reply) => {
    nativeSignal = request.signal;
    reply.raw.once('close', () => { nativeClosed = true; });
    return reply.send(htmlResponse(() => h(Suspense, { fallback: 'waiting' }, new Promise(() => {})), { signal: nativeSignal }));
});

// A bounded separate transport probe, not a throughput benchmark or a
// claim that application promises are demand-gated by network backpressure.
let pulls = 0;
const chunk = new Uint8Array(256 * 1024).fill(97), count = 128;
app.get('/pressure', (_request, reply) => reply.send(new Response(new ReadableStream({
    pull(controller) {
        if (pulls === count) return controller.close();
        pulls++;
        controller.enqueue(chunk);
    }
}, { highWaterMark: 0 }), { headers: { 'content-type': 'application/octet-stream' } })));

const origin = await app.listen({ port: 0, host: '127.0.0.1' });
const fetchRoute = (path, options = {}) => fetch(origin + path, { signal: AbortSignal.timeout(8000), ...options });
const release = (label, side, value) => gates.get(label + ':' + side).resolve(value);
const fail = (label, side, error) => gates.get(label + ':' + side).reject(error);
async function until(test, label) {
    for (let n = 0; n < 200; n++) {
        if (test()) return;
        await delay(10);
    }
    throw new Error('Missing ' + label);
}
async function readUntil(reader, pattern, prior = '') {
    const decoder = new TextDecoder();
    let html = prior;
    while (!pattern.test(html)) {
        const part = await reader.read();
        assert(!part.done, 'unexpected end while waiting for ' + pattern);
        html += decoder.decode(part.value, { stream: true });
    }
    return html;
}
async function finish(reader) {
    const decoder = new TextDecoder();
    let result = '';
    for (;;) {
        const part = await reader.read();
        if (part.done) return result + decoder.decode();
        result += decoder.decode(part.value, { stream: true });
    }
}
function nonce(response) {
    assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('content-encoding'), null);
    const match = /script-src 'nonce-([^']+)'/.exec(response.headers.get('content-security-policy'));
    assert(match);
    return match[1];
}
async function shell(label, options = {}) {
    const response = await fetchRoute('/report?label=' + encodeURIComponent(label), options);
    assert.equal(response.status, 200);
    const value = nonce(response);
    const reader = response.body.getReader();
    const html = await readUntil(reader, /<\/script>/);
    assert.match(html, /Loading stock…/);
    assert.match(html, /Loading delivery…/);
    assert.doesNotMatch(html, /<template data-lume-chunk=/);
    return { value, reader, html };
}
try {
    const before = [prepares, loads];
    const head = await fetchRoute('/report', { method: 'HEAD' });
    assert.equal(head.status, 200); nonce(head); assert.equal(await head.text(), '');
    const plainHead = await fetchRoute('/buffered', { method: 'HEAD' });
    assert.equal(plainHead.status, 200);
    assert.equal(plainHead.headers.get('content-security-policy'), "default-src 'none'; script-src 'none'");
    assert.equal(await plainHead.text(), '');
    assert.equal((await fetchRoute('/missing')).status, 404);
    assert.equal((await fetchRoute('/report?label=')).status, 400);
    assert.deepEqual([prepares, loads], before);
    const buffered = await fetchRoute('/buffered?label=plain');
    assert.equal(buffered.status, 200);
    assert.equal(buffered.headers.get('content-security-policy'), "default-src 'none'; script-src 'none'");
    const plain = await buffered.text();
    assert.match(plain, /&lt;ready&gt; &amp; done/);
    assert.doesNotMatch(plain, /<script|data-lume-/);

    const [a, b] = await Promise.all([shell('A & <one>'), shell('B')]);
    assert.notEqual(a.value, b.value);
    for (const [label, output] of [['B', b], ['A & <one>', a]]) {
        release(label, 'delivery', label + ' delivered');
        const partial = await readUntil(output.reader, /<template data-lume-chunk="1">[\s\S]*<\/script>/);
        assert.doesNotMatch(partial, /<template data-lume-chunk="0"/);
        release(label, 'stock', label + ' stocked');
        const entire = output.html + partial + await finish(output.reader);
        assert.deepEqual([...entire.matchAll(/<script nonce="([^"]+)">/g)].map(m => m[1]),
            Array(3).fill(output.value));
        assert(entire.includes(label === 'B' ? 'B stocked' : 'A &amp; &lt;one&gt; stocked'));
        assert(!entire.includes(label === 'B' ? a.value : b.value));
    }
    const early = await fetchRoute('/report?label=early');
    assert.equal(early.status, 500);
    assert.equal(await early.text(), 'Unable to render report.');
    await until(() => aborted.has('early:stock') && aborted.has('early:delivery'), 'pre-shell cancellation');

    const recover = await shell('recover');
    fail('recover', 'delivery', new Error('recoverable'));
    assert.match(await readUntil(recover.reader, /<template data-lume-chunk="1">[\s\S]*<\/script>/), /Unable to load counts/);
    release('recover', 'stock', 'still works');
    assert.match(await finish(recover.reader), /still works/);

    const fatal = await shell('fatal');
    fail('fatal', 'delivery', new Error('fatal'));
    await assert.rejects(finish(fatal.reader));
    await until(() => aborted.has('fatal:stock'), 'late failure cancellation');

    const controller = new AbortController();
    const disconnected = await shell('disconnect', { signal: controller.signal });
    controller.abort();
    await assert.rejects(finish(disconnected.reader));
    await until(() => aborted.has('disconnect:stock') && aborted.has('disconnect:delivery'), 'disconnect cancellation');
    assert.equal(aborted.get('disconnect:stock'), signals.get('disconnect').reason);

    const cancelled = await shell('cancel-reader');
    await cancelled.reader.cancel('done reading');
    await until(() => aborted.has('cancel-reader:stock') && aborted.has('cancel-reader:delivery'),
        'client reader cancellation');
    assert.equal(aborted.get('cancel-reader:stock'), signals.get('cancel-reader').reason);

    const native = await fetchRoute('/native-status');
    assert.equal(native.status, 201);
    assert.equal(native.headers.get('x-probe'), 'value');
    assert.match(await native.text(), /created/);
    assert.deepEqual(hook, [200, undefined, 201]);

    const rawController = new AbortController();
    const nativePending = await fetchRoute('/native-disconnect', { signal: rawController.signal });
    const nativeReader = nativePending.body.getReader();
    assert.match(await readUntil(nativeReader, /waiting/), /waiting/);
    rawController.abort();
    await until(() => nativeClosed && nativeSignal.aborted, 'native request.signal disconnect');

    // Pause actual loopback client reading at the first data chunk and wait
    // for the transport to fill. Record observed pull count, then drain.
    const slow = await new Promise((resolve, reject) => {
        const req = get(origin + '/pressure', res => { res.pause(); resolve(res); });
        req.on('error', reject);
        req.setTimeout(8000, () => req.destroy(new Error('pressure timeout')));
    });
    await delay(150);
    const pausedPulls = pulls;
    assert(pausedPulls > 0 && pausedPulls < count);
    const digest = createHash('sha256'); let bytes = 0;
    for await (const part of slow) { digest.update(part); bytes += part.length; }
    const expected = createHash('sha256');
    for (let i = 0; i < count; i++) expected.update(chunk);
    assert.equal(bytes, chunk.length * count);
    assert.equal(digest.digest('hex'), expected.digest('hex'));
    assert.equal(pulls, count);
    console.log('Transport pull count paused:', pausedPulls, 'of', count, '; final bytes:', bytes);

    const healthy = await fetchRoute('/report?label=healthy');
    assert.equal(healthy.status, 200);
    assert.match(await healthy.text(), /&lt;ready&gt; &amp; done/);
    assert(errors.includes('private metadata failure'));
    console.log('Native Response, headers, HEAD/404/400, buffered, two ordered completions, error/cancel/disconnect, hook metadata and healthy follow-up passed.');
} finally {
    for (const item of gates.values()) item.resolve('cleanup');
    app.server.closeAllConnections();
    await app.close();
}
