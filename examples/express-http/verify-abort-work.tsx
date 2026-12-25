import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { ServerResponse } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { setImmediate as turn } from 'node:timers/promises';
import { htmlResponse, Suspense } from 'lume-ssr';
import type { SafeString } from 'lume-ssr';
type Markup = string | SafeString;

const baseline = process.argv[2] === 'baseline';
assert(process.argv[2] === undefined || baseline);
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE details (id INTEGER PRIMARY KEY, name TEXT NOT NULL)');
db.prepare('INSERT INTO details VALUES (?, ?)').run(1, '<private-looking> & value');
const statement = db.prepare('SELECT name FROM details WHERE id = ?');
const reads = new Map<string, number>();
const thenReads = new Map<string, number>();
const errors = new Map<string, unknown>();
const reasons = new Map<string, Error>();
const pending = new Map<string, (error: Error) => void>();
const disconnects = new Map<string, AbortSignal>();

// Lazy query wrapper: the actual local SQL read only happens when assimilated.
// It stands in for query-builder PromiseLike values, not a Prisma integration.
function details(path: string): PromiseLike<Markup> {
    function then<T = Markup, U = never>(
        resolve?: ((value: Markup) => T | PromiseLike<T>) | null,
        reject?: ((reason: unknown) => U | PromiseLike<U>) | null
    ): PromiseLike<T | U> {
        return Promise.resolve().then(() => {
            reads.set(path, (reads.get(path) ?? 0) + 1);
            const row = statement.get(1);
            return <p id="detail">{String(row?.name)}</p>;
        }).then(resolve, reject);
    }
    return {
        get then() {
            thenReads.set(path, (thenReads.get(path) ?? 0) + 1);
            return then;
        }
    };
}

// A local verification adapter, not a new framework API or deployment recipe.
// Read before committing headers; a fatal late failure destroys the socket.
async function send(response: Response, res: ServerResponse, signal: AbortSignal, path: string) {
    const reader = response.body!.getReader();
    try {
        let chunk = await reader.read();
        if (res.destroyed) return;
        res.writeHead(response.status, Object.fromEntries(response.headers));
        while (!chunk.done) {
            if (!res.write(chunk.value)) await once(res, 'drain', { signal });
            chunk = await reader.read();
            if (res.destroyed) return;
        }
        res.end();
    } catch (error) {
        errors.set(path, error);
        if (res.destroyed) return;
        if (res.headersSent) res.destroy();
        else res.writeHead(signal.aborted ? 503 : 500, { 'content-type': 'text/plain' }).end('Request stopped');
    } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
    }
}

const server = createServer(async (req, res) => {
    const path = req.url ?? '/';
    if (req.method === 'HEAD') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end();
        return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const reason = new Error('Application cancelled: ' + path);
    reasons.set(path, reason);
    disconnects.set(path, signal);
    res.once('close', () => {
        if (!res.writableFinished) controller.abort(reason);
    });

    const nonce = randomBytes(18).toString('base64');
    const headers = {
        'content-security-policy': "default-src 'none'; script-src 'nonce-" + nonce + "'; style-src 'unsafe-inline'",
        'cache-control': 'no-store'
    };
    const page = () => {
        if (path.startsWith('/root')) {
            const query = details(path);
            if (path === '/root-abort') controller.abort(reason);
            return query;
        }
        const failed = new Promise<never>((_resolve, reject) => {
            pending.set(path, reject);
            signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        });
        return <main><h1>Report</h1>
            <Suspense fallback={<p>Loading details…</p>} onError={() => {
                const query = details(path);
                if (path === '/recovery-abort') controller.abort(reason);
                return query;
            }}>{failed}</Suspense>
        </main>;
    };
    await send(htmlResponse(page, { signal, nonce, headers }), res, signal, path);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = server.address();
assert(address && typeof address !== 'string');
const get = (path: string, init?: RequestInit) => fetch('http://127.0.0.1:' + address.port + path,
    { signal: AbortSignal.timeout(5000), ...init });
const count = (path: string) => reads.get(path) ?? 0;
function expectedSkipped(path: string) {
    const expected = baseline ? 1 : 0;
    assert.equal(count(path), expected, path + ' SQL reads');
    assert.equal((thenReads.get(path) ?? 0) > 0, baseline, path + ' then getter');
    assert.equal(errors.get(path), reasons.get(path), path + ' original abort reason');
}

async function shell(path: string) {
    const response = await get(path);
    assert.equal(response.status, 200);
    const nonce = /script-src 'nonce-([^']+)'/.exec(response.headers.get('content-security-policy')!)?.[1];
    assert(nonce);
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let html = '';
    while (!html.includes('</script>')) {
        const chunk = await reader.read();
        assert(!chunk.done);
        html += decoder.decode(chunk.value, { stream: true });
    }
    assert.match(html, /Loading details…/);
    assert.ok(html.includes('<script nonce="' + nonce + '">'));
    assert.doesNotMatch(html, /private-looking/);
    return { reader, decoder, html, nonce };
}

try {
    const head = await get('/root-normal', { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    assert.equal(count('/root-normal'), 0);

    const stopped = await get('/root-abort');
    assert.equal(stopped.status, 503);
    assert.equal(await stopped.text(), 'Request stopped');
    await turn();
    expectedSkipped('/root-abort');

    const normal = await get('/root-normal');
    assert.equal(normal.status, 200);
    assert.equal(await normal.text(), '<p id="detail">&lt;private-looking&gt; &amp; value</p>');
    assert.equal(count('/root-normal'), 1);

    const late = await shell('/recovery-abort');
    pending.get('/recovery-abort')!(new Error('Primary lookup failed'));
    await assert.rejects(late.reader.read(), TypeError);
    await turn();
    expectedSkipped('/recovery-abort');

    const recovered = await shell('/recovery-normal');
    pending.get('/recovery-normal')!(new Error('Primary lookup failed'));
    let replacement = '';
    for (;;) {
        const chunk = await recovered.reader.read();
        if (chunk.done) break;
        replacement += recovered.decoder.decode(chunk.value, { stream: true });
    }
    replacement += recovered.decoder.decode();
    assert.match(replacement, /<template data-lume-chunk="0"><p id="detail">&lt;private-looking&gt; &amp; value<\/p><\/template>/);
    assert.ok(replacement.includes('<script nonce="' + recovered.nonce + '">'));
    assert.equal(count('/recovery-normal'), 1);

    const abandoned = await shell('/disconnect');
    const disconnectSignal = disconnects.get('/disconnect')!;
    const closed = once(disconnectSignal, 'abort', { signal: AbortSignal.timeout(5000) });
    await abandoned.reader.cancel();
    await closed;
    await turn();
    assert.equal(count('/disconnect'), 0);
    assert.equal(thenReads.has('/disconnect'), false);

    const follow = await get('/root-normal');
    assert.equal(follow.status, 200);
    assert.match(await follow.text(), /&lt;private-looking&gt;/);
    assert.equal(count('/root-normal'), 2);
    console.log(baseline ? 'Baseline reproduces two unwanted local SQL reads.' : 'Fixed: both aborted callbacks skipped SQL and then access.');
    console.log('HTTP controls: HEAD no read, ordinary lazy query, nonce CSP, late 200 body failure, normal recovery, real disconnect, healthy follow-up.');
} finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    db.close();
}
