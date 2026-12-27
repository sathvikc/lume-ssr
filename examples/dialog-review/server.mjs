import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { h, raw, renderToString, renderDocument, htmlResponse, sequenceResponse, Suspense } from 'lume-ssr';
import { Controls, Page, Status, item } from './view.js';

export const head = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Workshop request</title></head><body>';
export const tail = '</body></html>';
const policy = "default-src 'none'; script-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const progressivePolicy = nonce => `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`;

export async function startServer({ hold = false, comparisons = {} } = {}) {
    const submissions = [];
    let release;
    const server = createServer(async (req, res) => {
        const path = new URL(req.url, 'http://localhost').pathname;
        const abort = new AbortController();
        const signal = abort.signal;
        let gateRelease;
        res.on('close', () => { if (!res.writableFinished) abort.abort(); gateRelease?.(); });
        const nonce = path === '/progressive' ? randomBytes(16).toString('base64') : undefined;
        const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
            'content-security-policy': nonce ? progressivePolicy(nonce) : policy };
        const send = (status, body) => { res.writeHead(status, headers); res.end(body); };
        async function streamed(response, wrap) {
            res.writeHead(response.status, headers);
            async function* chunks() {
                if (wrap) yield head;
                for await (const chunk of response.body) yield chunk;
                if (wrap) yield tail;
            }
            await pipeline(Readable.from(chunks()), res);
        }
        try {
            if (path === '/receipt') {
                if (req.method !== 'POST') return send(405, 'POST required');
                if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type'] ?? ''))
                    return send(415, 'Expected URL encoded form');
                const chunks = [];
                let bytes = 0;
                for await (const chunk of req) {
                    bytes += chunk.length;
                    if (bytes > 4096) return send(413, 'Form too large');
                    chunks.push(chunk);
                }
                const body = Buffer.concat(chunks).toString('utf8');
                const fields = new URLSearchParams(body);
                const single = name => fields.getAll(name).length === 1 ? fields.get(name) : null;
                const quantity = single('quantity'), note = single('note');
                const valid = single('item') === item && /^[1-9]$/.test(quantity ?? '') &&
                    (single('delivery') === 'pickup' || single('delivery') === 'ship') &&
                    note !== null && note.trim().length > 0 && note.replace(/\r\n/g, '\n').length <= 160 &&
                    single('intent') === 'confirm' && (fields.getAll('notify').length === 0 || single('notify') === 'yes') &&
                    [...fields.keys()].every(name => ['item','quantity','delivery','notify','note','intent'].includes(name));
                submissions.push({ method: req.method, body, entries: [...fields], valid });
                if (!valid) return send(422, 'Invalid request');
                const receipt = renderDocument({ head: h('title', null, 'Request preview'),
                    body: h('main', null, h('h1', null, 'Request preview — nothing saved'),
                        h('dl', null, [...fields].map(([name, value]) => h('div', null,
                            h('dt', null, name), h('dd', { 'data-field': name }, value))))) });
                return send(200, receipt);
            }
            if (req.method !== 'GET') return send(405, 'GET required');
            if (Object.hasOwn(comparisons, path)) return send(200, comparisons[path]);
            if (path === '/review' || path === '/bad-cancel' || path === '/outside-dialog') {
                const variant = path === '/review' ? 'review' : path === '/bad-cancel' ? 'bad-cancel' : 'outside';
                return send(200, head + await renderToString(h(Page, { variant, status: h(Status, null) })) + tail);
            }
            if (path === '/' || path === '/sync')
                return send(200, head + await renderToString(h(Page, { variant: 'modal', status: h(Status, null) })) + tail);
            if (path === '/resolved')
                return await streamed(htmlResponse(() => h(Page, { variant: 'modal', status: h(Status, null) }),
                    { signal, progressive: false }), true);
            if (path === '/ordered')
                return await streamed(sequenceResponse(async function* () {
                    yield h(Controls, { variant: 'modal' }); yield h(Status, null);
                }, { signal, before: () => raw(head + '<main>'), after: () => raw('</main>' + tail) }), false);
            if (path === '/progressive') {
                const gate = new Promise(resolve => { gateRelease = resolve; release = resolve; });
                const timer = hold ? null : setTimeout(gateRelease, 400);
                try {
                    return await streamed(htmlResponse(() => h(Page, { variant: 'modal', status:
                        h(Suspense, { fallback: h('p', { id: 'waiting' }, 'Checking stock…') },
                            gate.then(() => h(Status, null))) }), { signal, nonce }), true);
                } finally { if (timer) clearTimeout(timer); }
            }
            return send(404, 'Not found');
        } catch (error) {
            if (res.headersSent) res.destroy(error);
            else send(500, 'Unable to render preview');
        }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    return { origin: 'http://127.0.0.1:' + server.address().port, submissions,
        release() { release?.(); }, async close() { release?.(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const app = await startServer();
    console.log('Preview:', app.origin + '/sync');
}
