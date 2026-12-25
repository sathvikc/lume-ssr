import assert from 'node:assert/strict';
import { once } from 'node:events';
import { get } from 'node:http';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { createGunzip, gunzipSync } from 'node:zlib';
import { createApp } from './build/app.js';

async function within(promise, label) {
    let timeout;
    try {
        return await Promise.race([promise, new Promise((_, reject) => {
            timeout = setTimeout(() => reject(new Error('Timed out: ' + label)), 5000);
        })]);
    } finally {
        clearTimeout(timeout);
    }
}

// Node's HTTP client returns coded bytes (not Fetch's automatically decoded body).
// Decode incrementally so the test can distinguish headers/gzip framing from HTML.
async function request(origin, path, encoding = 'gzip', method = 'GET') {
    const response = await within(new Promise((resolve, reject) => {
        const req = get(origin + path, { method, headers: { 'accept-encoding': encoding } }, resolve);
        req.on('error', reject);
    }), 'HTTP headers');
    const raw = [];
    const decoded = [];
    let shellSeen = false;
    let markShell;
    let markRaw;
    const shell = new Promise(resolve => { markShell = resolve; });
    const receivedRaw = new Promise(resolve => { markRaw = resolve; });
    response.on('data', chunk => { raw.push(chunk); markRaw(); });
    const sink = new Writable({
        write(chunk, _encoding, callback) {
            decoded.push(chunk);
            if (!shellSeen) {
                const html = Buffer.concat(decoded).toString('utf8');
                if (html.includes('Loading counts…') && html.includes('</script>')) {
                    shellSeen = true;
                    markShell(html);
                }
            }
            callback();
        }
    });
    const stages = response.headers['content-encoding'] === 'gzip'
        ? [response, createGunzip(), sink] : [response, sink];
    const done = pipeline(...stages).then(() => ({
        html: Buffer.concat(decoded).toString('utf8'), raw: Buffer.concat(raw)
    }));
    // Callers deliberately destroy a socket or test a failed body.
    done.catch(() => {});
    return { response, shell, receivedRaw, done, sawShell: () => shellSeen };
}

function hasVaryToken(value, token) {
    return typeof value === 'string'
        && value.split(',').some(item => item.trim().toLowerCase() === token.toLowerCase());
}

for (const value of ['Accept-Encoding', 'Origin, Accept-Encoding', 'Origin,Accept-Encoding',
    'Origin,\tAccept-Encoding', 'accept-encoding, Origin', 'ORIGIN, ACCEPT-ENCODING']) {
    assert.equal(hasVaryToken(value, 'Accept-Encoding'), true, value);
}
for (const value of [undefined, '', 'Origin', 'X-Accept-Encoding', 'Accept-Encoding-Extra', 'Accept-Encoding;foo']) {
    assert.equal(hasVaryToken(value, 'Accept-Encoding'), false, value);
}

function expectHeaders(client, gzip) {
    const { statusCode, headers } = client.response;
    assert.equal(statusCode, 200);
    assert.equal(headers['content-type'], 'text/html; charset=utf-8');
    assert.equal(headers['cache-control'], 'no-store');
    assert.equal(headers['x-content-type-options'], 'nosniff');
    assert.equal(headers['content-length'], undefined);
    assert.equal(headers['content-encoding'], gzip ? 'gzip' : undefined);
    if (gzip) assert(hasVaryToken(headers.vary, 'Accept-Encoding'), 'missing Accept-Encoding Vary token');
    const nonce = /script-src 'nonce-([^']+)'/.exec(headers['content-security-policy'])?.[1];
    assert(nonce);
    assert.equal(headers['content-security-policy'], `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'`);
    return nonce;
}

function verifyDocument(client, result, gzip, expected = 'Results &amp; &lt;done&gt;') {
    const nonce = expectHeaders(client, gzip);
    const scripts = [...result.html.matchAll(/<script nonce="([^"]+)">/g)].map(m => m[1]);
    assert.deepEqual(scripts, [nonce, nonce]);
    assert.ok(result.html.includes(expected));
    if (gzip) {
        assert.deepEqual([...result.raw.subarray(0, 2)], [0x1f, 0x8b]);
        assert.equal(gunzipSync(result.raw).toString('utf8'), result.html);
    } else assert.equal(result.raw.toString('utf8'), result.html);
    return result.html.replaceAll(nonce, '[nonce]');
}

const measurements = [];
let expectedDocument;
for (const [mode, encoding] of [['off', 'gzip'], ['default', 'gzip'], ['flush', 'gzip'], ['flush', 'identity']]) {
    const gates = new Map();
    const aborted = new Map();
    const app = createApp({
        compressionMode: mode,
        prepare(queue) {
            if (queue === 'early') throw new Error('Private metadata failure');
            return queue;
        },
        load(queue, signal) {
            const result = new Promise((resolve, reject) => {
                gates.set(queue, { resolve, reject, signal });
                signal.addEventListener('abort', () => {
                    aborted.set(queue, signal.reason);
                    reject(signal.reason);
                }, { once: true });
            });
            return result;
        },
        recover(error) {
            if (error.message === 'fatal') throw error;
            return 'Unable to load counts.';
        }
    });
    app.set('env', 'test');
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    const route = queue => '/report?queue=' + queue;
    const open = queue => request(origin, route(queue), encoding);
    const gzip = mode !== 'off' && encoding === 'gzip';
    const settle = (queue, label = 'Results & <done>') => gates.get(queue).resolve([{ label, count: 3 }]);
    try {
        const client = await open('same');
        const nonce = expectHeaders(client, gzip);
        await within(client.receivedRaw, 'first encoded bytes');
        if (mode === 'default') {
            // Keep the data gate closed after headers and gzip framing arrive.
            await delay(200);
            assert.equal(client.sawShell(), false, 'small default-compressed shell unexpectedly decoded');
        } else {
            const html = await within(client.shell, 'decoded shell with data still gated');
            assert.doesNotMatch(html, /data-lume-chunk="0"/);
        }
        assert.equal(gates.get('same').signal.aborted, false);
        const shellBeforeData = client.sawShell();
        settle('same');
        const result = await within(client.done, 'complete document');
        const normalized = verifyDocument(client, result, gzip);
        if (expectedDocument === undefined) expectedDocument = normalized;
        else assert.equal(normalized, expectedDocument);
        measurements.push({ mode, encoding, shellBeforeData, bodyBytes: result.raw.length, decodedBytes: Buffer.byteLength(result.html) });

        if (mode !== 'flush' || !gzip) continue;

        // A fresh nonce stays independent through compression.
        const other = await open('other');
        const otherNonce = expectHeaders(other, true);
        assert.notEqual(nonce, otherNonce);
        await within(other.shell, 'second shell');
        settle('other');
        verifyDocument(other, await within(other.done, 'second document'), true);

        // A slow-reading real socket gets a large, poorly compressible replacement intact.
        const large = await open('large');
        await within(large.shell, 'large shell');
        large.response.pause();
        let seed = 0xabcdef01;
        let text = '';
        for (let i = 0; i < 256 * 1024; i++) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            text += String.fromCharCode(65 + ((seed >>> 24) % 26));
        }
        settle('large', text);
        await delay(100);
        large.response.resume();
        const big = await within(large.done, 'large compressed body');
        verifyDocument(large, big, true, text);
        assert.equal(gates.get('large').signal.aborted, false);

        const recover = await open('recover');
        await within(recover.shell, 'recovery shell');
        gates.get('recover').reject(new Error('private detail'));
        const recovered = await within(recover.done, 'recovery body');
        verifyDocument(recover, recovered, true, 'Unable to load counts.');
        assert.doesNotMatch(recovered.html, /private detail/);

        const fatal = await open('fatal');
        await within(fatal.shell, 'fatal shell');
        gates.get('fatal').reject(new Error('fatal'));
        await assert.rejects(within(fatal.done, 'fatal body'), error => !error.message.startsWith('Timed out'));
        assert.equal(fatal.response.statusCode, 200);
        assert.equal(gates.get('fatal').signal.aborted, true);

        const cancel = await open('cancel');
        await within(cancel.shell, 'cancel shell');
        const signal = gates.get('cancel').signal;
        const abort = once(signal, 'abort');
        cancel.response.destroy();
        await assert.rejects(within(cancel.done, 'closed body'));
        await within(abort, 'upstream cancellation');
        assert.equal(aborted.get('cancel'), signal.reason);

        const early = await open('early');
        assert.equal(early.response.statusCode, 500);
        assert.equal(early.response.headers['content-security-policy'], undefined);
        assert.equal((await within(early.done, 'early failure')).html, 'Unable to render report.');

        const head = await request(origin, route('head'), encoding, 'HEAD');
        assert.equal(head.response.statusCode, 200);
        assert.equal((await within(head.done, 'HEAD')).raw.length, 0);
        assert.equal(gates.has('head'), false);
        console.log('Flushed gzip: distinct nonce, paused-reader 256 KiB replacement, safe recovery, late body failure, disconnect abort, clean 500, bodyless HEAD.');
    } finally {
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
    }
}
console.table(measurements);
