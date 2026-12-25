import assert from 'node:assert/strict';
import { get } from 'node:http';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, gunzipSync } from 'node:zlib';

export async function within(promise, label) {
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
export async function request(origin, path, encoding = 'gzip', method = 'GET') {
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

export function hasVaryToken(value, token) {
    return typeof value === 'string'
        && value.split(',').some(item => item.trim().toLowerCase() === token.toLowerCase());
}

export function expectHeaders(client, gzip, allowLength = false) {
    const { statusCode, headers } = client.response;
    assert.equal(statusCode, 200);
    assert.equal(headers['content-type'], 'text/html; charset=utf-8');
    assert.equal(headers['cache-control'], 'no-store');
    assert.equal(headers['x-content-type-options'], 'nosniff');
    if (!allowLength) assert.equal(headers['content-length'], undefined);
    assert.equal(headers['content-encoding'], gzip ? 'gzip' : undefined);
    if (gzip) assert(hasVaryToken(headers.vary, 'Accept-Encoding'), 'missing Accept-Encoding Vary token');
    const nonce = /script-src 'nonce-([^']+)'/.exec(headers['content-security-policy'])?.[1];
    assert(nonce);
    assert.equal(headers['content-security-policy'], `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'`);
    return nonce;
}

export function verifyDocument(client, result, gzip, expected = 'Results &amp; &lt;done&gt;', allowLength = false) {
    const nonce = expectHeaders(client, gzip, allowLength);
    if (client.response.headers['content-length'] !== undefined) {
        assert.equal(Number(client.response.headers['content-length']), result.raw.length);
    }
    const scripts = [...result.html.matchAll(/<script nonce="([^"]+)">/g)].map(m => m[1]);
    assert.deepEqual(scripts, [nonce, nonce]);
    assert.ok(result.html.includes(expected));
    if (gzip) {
        assert.deepEqual([...result.raw.subarray(0, 2)], [0x1f, 0x8b]);
        assert.equal(gunzipSync(result.raw).toString('utf8'), result.html);
    } else assert.equal(result.raw.toString('utf8'), result.html);
    return result.html.replaceAll(nonce, '[nonce]');
}
