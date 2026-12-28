import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { h, raw, sequenceResponse } from 'lume-ssr';
import { createHash } from 'node:crypto';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const rows = ['Tea & coffee', 'Filter <fine>', '<script>not code</script>'];
const later = () => new Promise(resolve => setImmediate(resolve));
function openDb() {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT NOT NULL)');
    const insert = db.prepare('INSERT INTO t VALUES (?,?)');
    rows.forEach((name, i) => insert.run(i + 1, name));
    return db;
}
function report(db, run, mode, failure) {
    // The factory returns a native synchronous SQLite iterator, not a wrapper.
    return sequenceResponse(() => {
        run.opens++;
        return db.prepare('SELECT id,name FROM t ORDER BY id').iterate();
    }, {
        before: () => raw('<!doctype html><html lang="en"><head><title>Inventory</title><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main><h1>Inventory</h1><ol>'),
        render: row => {
            run.seen.push(row.id);
            if (mode === 'failure' && row.id === 2) throw failure;
            return h('li', { 'data-id': row.id }, row.name);
        },
        after: () => {
            run.footer++;
            return raw('</ol><p>Report complete.</p></main></body></html>');
        },
        headers: { 'content-security-policy': "default-src 'none'", 'cache-control': 'no-store' }
    });
}
const fresh = () => ({ opens: 0, seen: [], footer: 0, lockObserved: false });
if (process.argv.includes('--serve')) {
    const server = createServer(async (req, res) => {
        if (req.url !== '/') return res.writeHead(404).end();
        if (req.method === 'HEAD') return res.writeHead(200, {'content-type':'text/html; charset=utf-8'}).end();
        if (req.method !== 'GET') return res.writeHead(405).end();
        const db = openDb(), run = fresh();
        try {
            const response = report(db, run, 'complete');
            res.writeHead(response.status, Object.fromEntries(response.headers));
            await pipeline(Readable.fromWeb(response.body), res);
        } catch (error) { res.destroy(error); }
        finally { db.close(); }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    console.log('http://127.0.0.1:' + server.address().port + '/');
} else {
    const cases = {};
    for (const mode of ['unread', 'shell-only', 'cancel', 'failure', 'complete']) {
        const db = openDb(), run = fresh(), failure = Error('mapper failed');
        try {
            const response = report(db, run, mode, failure);
            const reader = response.body.getReader(), decoder = new TextDecoder(), pieces = [];
            const next = async () => {
                const chunk = await reader.read();
                if (!chunk.done) pieces.push(decoder.decode(chunk.value));
                return chunk.done;
            };
            await later();
            assert.equal(run.opens, 0);
            if (mode !== 'unread') {
                assert.equal(await next(), false);
                await later();
                assert.equal(run.opens, 0);
            }
            if (['cancel', 'failure', 'complete'].includes(mode)) {
                assert.equal(await next(), false);
                await later();
                assert.deepEqual(run.seen, [1]);
                // A real active SQLite statement prevents dropping this table.
                assert.throws(() => db.exec('DROP TABLE t'), /locked/);
                run.lockObserved = true;
            }
            if (mode === 'failure') {
                await assert.rejects(reader.read(), error => error === failure);
                await later();
                assert.deepEqual(run.seen, [1, 2]);
            } else if (mode === 'complete') {
                while (!await next()) {}
                assert.deepEqual(run.seen, [1, 2, 3]);
                assert.equal(run.footer, 1);
            } else await reader.cancel('not needed');
            if (mode !== 'complete') assert.equal(run.footer, 0);
            // Prove the native iterator returned or exhausted, not merely that a mock was called.
            db.exec('DROP TABLE t');
            const html = pieces.join('');
            if (mode === 'complete') {
                assert.match(html, /&lt;script&gt;not code&lt;\/script&gt;/);
                assert.doesNotMatch(html, /<script/);
            }
            const bytes = Buffer.from(html);
            cases[mode] = {
                ...run, dropAfter: true, bytes: bytes.length, gzip: gzipSync(bytes).length,
                brotli: brotliCompressSync(bytes).length, sha256: createHash('sha256').update(bytes).digest('hex'),
                html
            };
        } finally { db.close(); }
    }
    console.log(JSON.stringify({ node: process.version, cases }, null, 2));
}
