import { createServer } from 'node:http';
import { once, setMaxListeners } from 'node:events';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { h, raw, sequenceResponse } from 'lume-ssr';
import { orderedWindow } from './rows.mjs';

const labels = ['Tea & coffee', '<Seasonal>', 'Rice', 'Café', 'Mango 🥭', 'Oats',
    'A "quote"', 'Bread', 'Apples', 'Pears', 'Beans', 'Lentils'];
const delays = [80, 15, 40, 70, 15, 40, 90, 20, 15, 65, 20, 35];
const ids = labels.map((_, i) => i);
export const shell = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Stock report</title></head><body><h1>Stock report</h1><ol>';
export const footer = '</ol><p>Report complete.</p></body></html>';
const headers = {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'content-security-policy': "default-src 'none'; script-src 'none'"
};
const limits = { sequential: 1, bounded: 3, eager: ids.length };

// A finite eager Promise.all control, not the recommended producer.
async function* eagerRows(load, signal) {
    signal.throwIfAborted();
    const work = new AbortController();
    const abort = () => work.abort(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    // Node 18 warns at eleven listeners; this control has exactly twelve
    // known timer subscriptions. Scope the ceiling to this one signal.
    setMaxListeners(ids.length, work.signal);
    const tasks = ids.map(id => load(id, work.signal));
    let ready = false;
    try {
        const all = await Promise.all(tasks);
        ready = true;
        yield* all;
    } finally {
        signal.removeEventListener('abort', abort);
        if (!ready) work.abort();
        await Promise.allSettled(tasks);
    }
}

export function createReport(mode, scenario = 'normal') {
    // These counters track simulated detail loads, not HTTP transport bytes.
    const stats = { opened: 0, started: 0, live: 0, peak: 0, finished: 0, failed: 0,
        aborted: 0, released: 0, yielded: 0, maxAhead: 0, completionOrder: [] };
    let releaseDone;
    const done = new Promise(resolve => { releaseDone = resolve; });
    let releaseGate;
    const gate = new Promise(resolve => { releaseGate = resolve; });
    async function waitForGate(signal) {
        signal.throwIfAborted();
        let rejectAbort;
        const aborted = new Promise((_, reject) => { rejectAbort = reject; });
        const abort = () => rejectAbort(signal.reason);
        signal.addEventListener('abort', abort, { once: true });
        try { await Promise.race([gate, aborted]); }
        finally { signal.removeEventListener('abort', abort); }
    }
    async function load(id, signal) {
        stats.started++;
        stats.live++;
        stats.peak = Math.max(stats.peak, stats.live);
        stats.maxAhead = Math.max(stats.maxAhead, stats.started - stats.yielded);
        try {
            // Normal: heterogeneous read-only simulated I/O.
            // Held controls wait cooperatively until cancellation (not a DB claim).
            if (scenario === 'disconnect' || (scenario === 'failure' && id >= 4) ||
                (['pause', 'rejection'].includes(scenario) && id >= 3)) {
                await wait(30000, null, { signal });
                throw Error('Held load unexpectedly completed');
            }
            if (scenario === 'rejection' && id === 0) {
                // An independently controlled slow first row.
                await waitForGate(signal);
            } else {
                await wait(scenario === 'rejection' && id === 1 ? 1 : delays[id], null, { signal });
            }
            signal.throwIfAborted();
            if ((scenario === 'failure' && id === 3) || (scenario === 'rejection' && id === 1)) {
                throw Error('Detail unavailable');
            }
            stats.finished++;
            stats.completionOrder.push(id);
            return { id, name: labels[id], stock: 20 + id };
        } catch (error) {
            if (signal.aborted) stats.aborted++;
            else stats.failed++;
            throw error;
        } finally {
            stats.live--;
        }
    }

    async function* open(signal) {
        stats.opened++;
        try {
            if (mode === 'eager') yield* eagerRows(load, signal);
            else yield* orderedWindow(ids, load, signal, limits[mode]);
        } finally {
            stats.released++;
            releaseDone();
        }
    }
    function response(signal) {
        return sequenceResponse(open, {
            signal, status: 202, headers,
            before: () => raw(shell),
            render: row => {
                stats.yielded++;
                return h('li', { 'data-id': row.id }, row.name, ': ', row.stock);
            },
            after: () => raw(footer)
        });
    }
    return { response, stats, done, releaseGate };
}

export async function startServer() {
    const runs = [];
    const server = createServer(async (req, res) => {
        let url;
        try { url = new URL(req.url, 'http://127.0.0.1'); }
        catch { return res.writeHead(400, headers).end(); }
        const mode = url.searchParams.get('mode') ?? 'bounded';
        const scenario = url.searchParams.get('scenario') ?? 'normal';
        if (url.pathname !== '/') return res.writeHead(404, headers).end();
        if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405, { ...headers, allow: 'GET, HEAD' }).end();
        if (!Object.hasOwn(limits, mode) || !['normal', 'disconnect', 'failure'].includes(scenario)) {
            return res.writeHead(400, headers).end();
        }
        if (req.method === 'HEAD') return res.writeHead(202, headers).end();
        const report = createReport(mode, scenario);
        if (runs.length === 64) runs.shift();
        runs.push(report);
        const work = new AbortController();
        const close = () => {
            if (!res.writableFinished) work.abort(Error('Client disconnected'));
        };
        res.once('close', close);
        try {
            const response = report.response(work.signal);
            res.writeHead(response.status, Object.fromEntries(response.headers));
            await pipeline(Readable.fromWeb(response.body), res);
        } catch {
            // A committed partial response cannot become a 500.
            if (!res.destroyed) res.destroy();
        } finally {
            res.off('close', close);
        }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return {
        origin: 'http://127.0.0.1:' + server.address().port,
        runs,
        close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); })
    };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log((await startServer()).origin);
