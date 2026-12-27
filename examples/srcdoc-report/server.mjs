import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { h, raw, renderDocument, renderToString, htmlResponse, sequenceResponse, Suspense } from 'lume-ssr';
import { Report, Preview, label } from './view.js';

export const head = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Stock preview</title></head><body><h1>Stock preview</h1>';
export const tail = '</body></html>';
export const previewLabel = 'Tea & <coffee>';
export const innerDocument = (name = label) => renderDocument({ head: h('title', null, 'Stock report'), body: h(Report, { name }) });
export async function startServer(comparisons = {}, hold = false) {
    const inner = await innerDocument();
    const preview = () => h(Preview, { document: inner, name: label });
    let releasePreview;
    const server = createServer(async (req, res) => {
        const path = new URL(req.url, 'http://localhost').pathname;
        const nonce = path === '/progressive' ? randomBytes(16).toString('base64') : undefined;
        const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
            'content-security-policy': "default-src 'none'; frame-src 'self' about:; base-uri 'none'; form-action 'none'; script-src " +
                (nonce ? "'nonce-" + nonce + "'; style-src 'unsafe-inline'" : "'none'") };
        const send = (status, body) => { res.writeHead(status, headers); res.end(body); };
        const controller = new AbortController();
        let release;
        res.on('close', () => { if (!res.writableFinished) controller.abort(); release?.(); });
        async function stream(response, wrap) {
            res.writeHead(response.status, headers);
            async function* chunks() {
                if (wrap) yield head;
                for await (const chunk of response.body) yield chunk;
                if (wrap) yield tail;
            }
            await pipeline(Readable.from(chunks()), res);
        }
        try {
            if (req.method !== 'GET') return send(405, 'GET required');
            if (Object.hasOwn(comparisons, path)) return send(200, comparisons[path]);
            if (path === '/report') return send(200, inner);
            // Readable fictional data for the same report, separate from
            // the deliberately adversarial label on the verification routes.
            if (path === '/preview') return send(200, head + await renderToString(h(Preview, {
                document: await innerDocument(previewLabel), name: previewLabel
            })) + tail);
            if (path === '/sync') return send(200, head + await renderToString(preview()) + tail);
            if (path === '/resolved') return await stream(htmlResponse(preview, { progressive: false, signal: controller.signal }), true);
            if (path === '/ordered') return await stream(sequenceResponse(async function* () { yield preview(); },
                { before: () => raw(head), after: () => raw(tail), signal: controller.signal }), false);
            if (path === '/progressive') {
                const gate = new Promise(resolve => { release = resolve; releasePreview = resolve; });
                const timer = setTimeout(release, hold ? 10000 : 500);
                try {
                    return await stream(htmlResponse(() => h(Suspense,
                        { fallback: h('a', { id: 'waiting', href: '/report' }, 'Open report directly') },
                        gate.then(preview)), { nonce, signal: controller.signal }), true);
                } finally { clearTimeout(timer); if (releasePreview === release) releasePreview = undefined; }
            }
            // Inert test-only counterexample, no executable payloads.
            if (path === '/outer-only') return send(200, head + h(Preview, { document: label, name: label }) + tail);
            if (path === '/no-sandbox') return send(200, head + h('iframe', { id: 'preview', title: label, srcdoc: inner }) + tail);
            return send(404, 'Not found');
        } catch (error) {
            if (res.headersSent) res.destroy(error); else send(500, 'Unable to render');
        }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    return { origin: 'http://127.0.0.1:' + server.address().port, release: () => releasePreview?.(),
        close: async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); } };
}
