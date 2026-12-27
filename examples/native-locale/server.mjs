import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { h, raw, renderDocument, htmlResponse, sequenceResponse, Suspense } from 'lume-ssr';
import { messages, Controls, Page, Status, Receipt } from './view.js';

function document(locale, body, title = messages[locale].title) {
    return renderDocument({ lang: locale, htmlAttrs: { dir: messages[locale].dir },
        head: h('title', null, title), body });
}
const direction = value => value === 'ltr' || value === 'rtl';
export async function startServer({ hold = false, comparisons = {} } = {}) {
    const submissions = [];
    let release;
    const server = createServer(async (req, res) => {
        const parts = (req.url ?? '').split('?')[0].split('/');
        const [, locale, path] = parts;
        if (parts.length !== 3 || !Object.hasOwn(messages, locale)) return res.writeHead(404).end('Unknown locale');
        const m = messages[locale];
        const nonce = path === 'progressive' ? randomBytes(16).toString('base64') : undefined;
        const headers = { 'content-type': 'text/html; charset=utf-8', 'content-language': locale,
            'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; form-action 'self'; base-uri 'none'; script-src " +
                (nonce ? "'nonce-" + nonce + "'; style-src 'unsafe-inline'" : "'none'") };
        const send = (status, body) => { res.writeHead(status, headers); res.end(body); };
        const controller = new AbortController();
        let releaseRequest;
        res.on('close', () => { if (!res.writableFinished) controller.abort(); releaseRequest?.(); });
        async function stream(response) {
            res.writeHead(response.status, headers);
            await pipeline(Readable.fromWeb(response.body), res);
        }
        try {
            if (path === 'receipt') {
                if (req.method !== 'POST') return send(405, 'POST required');
                if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type'] ?? ''))
                    return send(415, 'Expected URL encoded form');
                const chunks = []; let bytes = 0;
                for await (const chunk of req) {
                    bytes += chunk.length;
                    if (bytes > 4096) return send(413, 'Form too large');
                    chunks.push(chunk);
                }
                const wire = Buffer.concat(chunks).toString('utf8');
                const fields = new URLSearchParams(wire);
                const single = name => fields.getAll(name).length === 1 ? fields.get(name) : null;
                const metadata = name => !fields.has(name) ? 'auto' : single(name);
                const title = single('title'), note = single('note');
                const titleDir = metadata('title.dir'), noteDir = metadata('note.dir');
                const valid = title !== null && title.trim().length > 0 && title.length <= 120 &&
                    note !== null && note.trim().length > 0 && note.replace(/\r\n/g,'\n').length <= 240 &&
                    (!fields.has('title.dir') || direction(titleDir)) && (!fields.has('note.dir') || direction(noteDir)) &&
                    single('intent') === 'preview' &&
                    [...fields.keys()].every(name => ['title','title.dir','note','note.dir','intent'].includes(name));
                submissions.push({ locale, method: req.method, wire, fields: [...fields], valid });
                if (!valid) return send(422, 'Invalid request');
                return send(200, await document(locale, h(Receipt, { locale, title,
                    note: note.replace(/\r\n/g,'\n'), titleDir, noteDir }), m.receipt));
            }
            if (req.method !== 'GET') return send(405, 'GET required');
            const route = '/' + locale + '/' + path;
            if (Object.hasOwn(comparisons, route)) return send(200, comparisons[route]);
            const view = (variant = 'normal', status = h(Status, { locale })) => h(Page, { locale, variant, status });
            if (['sync','no-dirname','fixed','no-isolation'].includes(path))
                return send(200, await document(locale, view(path === 'sync' ? 'normal' : path)));
            if (path === 'resolved') return await stream(htmlResponse(() => document(locale, view()),
                { progressive: false, signal: controller.signal }));
            if (path === 'ordered') {
                // Only fixed, allowlisted locale metadata and rendered title
                // enter the trusted shell; row/data text stays JSX children.
                const head = raw('<!doctype html><html lang="' + locale + '" dir="' + m.dir +
                    '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">' +
                    h('title', null, m.title) + '</head><body><main>');
                return await stream(sequenceResponse(async function* () {
                    yield h(Controls, { locale }); yield h(Status, { locale });
                }, { before: () => head, after: () => raw('</main></body></html>'), signal: controller.signal }));
            }
            if (path === 'progressive') {
                const gate = new Promise(resolve => { release = releaseRequest = resolve; });
                const timer = hold ? null : setTimeout(releaseRequest, 400);
                try {
                    return await stream(htmlResponse(() => document(locale, view('normal', h(Suspense,
                        { fallback: h('p', { id: 'waiting' }, m.waiting) }, gate.then(() => h(Status, { locale }))))),
                    { nonce, signal: controller.signal }));
                } finally { if (timer) clearTimeout(timer); if (release === releaseRequest) release = undefined; }
            }
            return send(404, 'Not found');
        } catch (error) {
            if (res.headersSent) res.destroy(error); else send(500, 'Unable to render');
        }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    return { origin: 'http://127.0.0.1:' + server.address().port, submissions,
        release: () => release?.(), async close() {
            release?.(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
        } };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const app = await startServer(); console.log(app.origin + '/ar/sync');
}
