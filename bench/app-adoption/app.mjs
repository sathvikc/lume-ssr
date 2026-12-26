import { createServer } from 'node:http';
import { once } from 'node:events';
import { views, ordered } from './adapters.mjs';

export const unsafe = '<img src=x onerror=alert(1)> &copy; "sample" 🍵';
export const heading = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Workshop stock</title><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main>';
export const tail = '</main></body></html>';
export const table = '<h1>Stock report</h1><table><caption>Workshop stock</caption><thead><tr><th scope="col">Item</th><th scope="col">Available</th></tr></thead><tbody>';
export const done = '</tbody></table><p id="complete">Report complete.</p>' + tail;
export function item(id, length = 0) { return id === 1 ? unsafe + 'x'.repeat(length) : `Part ${id} 🍵` + 'x'.repeat(length); }
const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; form-action 'self'; base-uri 'none'" };

export function search(view, query) {
    const { h, text, render } = view;
    // Kita needs ampersand escaped to preserve literal entity spelling in attributes.
    const value = view === views.kita ? query.replaceAll('&', '&amp;') : query;
    return heading + render(h('section', null,
        h('h1', null, 'Stock lookup'), h('form', { method: 'get', action: '' },
            h('label', { for: 'q' }, 'Search'), h('input', { id: 'q', name: 'q', value }), h('button', { type: 'submit' }, 'Find')),
        h('p', { id: 'query' }, text(query)), h('ul', null, h('li', null, text(item(1)))))) + tail;
}
function row(view, id, length) {
    const { h, text } = view;
    return h('tr', { 'data-row': id }, h('th', { scope: 'row' }, text(item(id, length))), h('td', null, id % 7));
}

export function serve(engine) {
    const view = views[engine];
    const runs = new Map();
    const server = createServer(async (req, res) => {
        const url = new URL(req.url, 'http://localhost');
        const stats = { requested: 0, yielded: 0, released: 0, aborted: 0, drains: 0, peakWritable: 0, peakHeap: 0, peakRSS: 0, release: null };
        const work = new AbortController();
        res.once('close', () => { if (!res.writableFinished) work.abort(new Error('client closed')); });
        const status = url.pathname === '/search' || url.pathname === '/report' ? 200 : 404;
        function send(code, body) { res.writeHead(code, headers); res.end(req.method === 'HEAD' ? undefined : body); }
        try {
            if (status === 404) return send(404, 'Not found');
            if (!['GET', 'HEAD'].includes(req.method)) return send(405, 'Method not allowed');
            if (url.searchParams.has('before')) return send(500, 'Preflight failed');
            if (req.method === 'HEAD') return send(200, '');
            if (url.pathname === '/search') return send(200, search(view, url.searchParams.get('q') ?? ''));
            const count = Number(url.searchParams.get('count') ?? 4), length = Number(url.searchParams.get('length') ?? 0), fail = Number(url.searchParams.get('fail') ?? 0);
            if (!Number.isInteger(count) || count < 1 || count > 512 || !Number.isInteger(length) || length < 0 || length > 32768) return send(400, 'Bad input');
            const key = url.searchParams.get('id');
            runs.set(key, stats);
            async function* fragments(signal, trusted, element) {
                try {
                    yield trusted(heading + table);
                    for (let id = 1; id <= count; id++) {
                        stats.requested++;
                        if (id === Number(url.searchParams.get('holdAt') ?? 1) && url.searchParams.has('hold')) {
                            await new Promise((resolve, reject) => {
                                const abort = () => { stats.release = null; reject(signal.reason); };
                                stats.release = () => { signal.removeEventListener('abort', abort); stats.release = null; resolve(); };
                                if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true });
                            });
                        }
                        signal.throwIfAborted();
                        if (id === fail) throw new Error('cursor failure');
                        stats.yielded++;
                        // Each fragment is a whole native row. The chosen renderer escapes data.
                        yield await element(row(view, id, length));
                    }
                    yield trusted(done);
                } finally {
                    stats.released++;
                    if (signal.aborted) stats.aborted++;
                }
            }
            if (url.searchParams.has('buffered')) {
                let body = '';
                for await (const chunk of fragments(work.signal, value => value, view.render)) body += chunk;
                return send(200, body);
            }
            for await (const chunk of ordered(engine, fragments, work.signal)) {
                if (!res.headersSent) res.writeHead(200, headers);
                if (!res.write(chunk)) { stats.drains++; await once(res, 'drain', { signal: work.signal }); }
                stats.peakWritable = Math.max(stats.peakWritable, res.writableLength);
                const memory = process.memoryUsage();
                stats.peakHeap = Math.max(stats.peakHeap, memory.heapUsed);
                stats.peakRSS = Math.max(stats.peakRSS, memory.rss);
            }
            res.end();
        } catch (error) {
            if (!res.headersSent && !res.destroyed) send(500, 'Render failed');
            else if (!res.destroyed) res.destroy(error);
        }
    });
    return { server, runs };
}
