import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { bufferedReport, orderedReport } from './report.mjs';
import { createCursor } from './fixture.mjs';

const headers = {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': "default-src 'none'; script-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
};

function bounded(url, key, fallback, min, max) {
    const text = url.searchParams.get(key);
    if (text === null) return fallback;
    if (!/^\d+$/.test(text)) throw new RangeError('Invalid report parameter');
    const value = Number(text);
    if (!Number.isSafeInteger(value) || value < min || value > max) throw new RangeError('Invalid report parameter');
    return value;
}

// Loopback app; extra adapters are only for the local comparison.
export async function startReportServer({ extra = {} } = {}) {
    const runs = [];
    const server = createServer(async (req, res) => {
        function finish(status, text) {
            res.writeHead(status, headers);
            res.end(req.method === 'HEAD' ? '' : text);
        }
        let url;
        try { url = new URL(req.url || '/', 'http://127.0.0.1'); }
        catch { return finish(400, 'Invalid request'); }
        if (url.pathname === '/favicon.ico') return finish(204, '');
        if (url.pathname !== '/') return finish(404, 'Not found');
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.writeHead(405, { ...headers, allow: 'GET, HEAD' });
            return res.end();
        }
        const mode = url.searchParams.get('mode') ?? 'ordered';
        if (!['ordered', 'buffered'].includes(mode) && !Object.hasOwn(extra, mode)) return finish(400, 'Unknown mode');
        let options;
        try {
            options = {
                count: bounded(url, 'count', 8, 0, 50000),
                delay: bounded(url, 'delay', 80, 0, 1000),
                failAt: bounded(url, 'failAt', 0, 0, 50000)
            };
        } catch {
            return finish(400, 'Invalid report parameters');
        }
        // Real apps do required setup/authorization before committing status.
        if (url.searchParams.has('before')) return finish(503, 'Report cannot start');
        if (req.method === 'HEAD') return finish(200, '');

        const cursor = createCursor(options);
        const run = { mode, options, stats: cursor.stats, complete: false, disconnected: false };
        if (runs.length === 100) runs.shift();
        runs.push(run);
        const work = new AbortController();
        const close = () => {
            if (!res.writableFinished) {
                run.disconnected = true;
                work.abort(new Error('HTTP response disconnected'));
            }
        };
        res.once('close', close);
        try {
            if (mode === 'buffered') {
                const html = await bufferedReport(cursor.openRows, { signal: work.signal });
                if (res.destroyed) return;
                finish(200, html);
            } else {
                const stream = mode === 'ordered'
                    ? orderedReport(cursor.openRows, { signal: work.signal })
                    : extra[mode](cursor.openRows, work.signal);
                res.writeHead(200, headers);
                await pipeline(Readable.fromWeb(stream), res);
            }
            run.complete = true;
        } catch {
            // Never fabricate success after a streamed response commits.
            if (!res.headersSent && !res.destroyed) finish(500, 'Report failed');
            else if (!res.destroyed) res.destroy();
        } finally {
            res.off('close', close);
        }
    });

    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return {
        origin: 'http://127.0.0.1:' + server.address().port,
        runs,
        async close() { await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }); }
    };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    console.log((await startReportServer()).origin);
}
