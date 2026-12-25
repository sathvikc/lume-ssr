import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { htmlResponse, renderToString } from 'lume-ssr';
import { defaults, locales, Page, tags, topics, type PageProps, type Values } from './view.js';

const policy = "default-src 'none'; script-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const headers = { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': policy, 'cache-control': 'no-store' };

function read(values: URLSearchParams | FormData): Values | undefined {
    function singleton(name: string) {
        const entries = values.getAll(name);
        return entries.length === 1 && typeof entries[0] === 'string' ? entries[0] : undefined;
    }
    function choices(name: string, allowed: string[]) {
        const entries = values.getAll(name);
        return entries.every((entry): entry is string => typeof entry === 'string' && allowed.includes(entry))
            && new Set(entries).size === entries.length ? entries : undefined;
    }
    const name = singleton('name'), note = singleton('note'), delivery = singleton('delivery'), locale = singleton('locale');
    const chosenTags = choices('tag', tags), chosenTopics = choices('topic', topics), notify = choices('notify', ['on']);
    if (!name?.trim() || name.length > 100 || note === undefined || note.length > 500
        || !delivery || !['pickup', 'remote'].includes(delivery) || !locale || !locales.includes(locale)
        || !chosenTags || !chosenTopics || !notify) return;
    return { name, note: note.replace(/\r\n?/g, '\n'), delivery, locale,
        tags: chosenTags, topics: chosenTopics, notify: notify.length === 1 };
}

async function response(request: Request) {
    const url = new URL(request.url);
    if (url.pathname !== '/buffered' && url.pathname !== '/streamed') return new Response('Not found', { status: 404 });
    const action = url.pathname;
    if (!['GET', 'HEAD', 'POST'].includes(request.method)) return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD, POST' } });
    const submitted = request.method === 'POST' || url.searchParams.has('intent');
    let props: PageProps = { action, values: defaults };
    let status = 200;
    if (submitted) {
        if (request.method === 'POST' && request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/x-www-form-urlencoded') {
            return new Response('Expected URL-encoded form', { status: 415 });
        }
        let fields: URLSearchParams | FormData;
        try { fields = request.method === 'POST' ? await request.formData() : url.searchParams; }
        catch { return new Response('Invalid form body', { status: 400 }); }
        const values = read(fields);
        if (!values) return new Response('Malformed preference fields', { status: 400 });
        // This demo does not use the displayed hidden/readonly fields as authority.
        const error = values.delivery === 'remote' && values.note.trim().length < 5 ? 'Add at least five characters for remote delivery.' : undefined;
        status = error ? 422 : 200;
        const received = Array.from(fields.entries()).filter((entry): entry is [string, string] => typeof entry[1] === 'string');
        props = { action, values, error, received };
    }
    if (request.method === 'HEAD') return new Response(null, { status, headers });
    if (action === '/streamed') return htmlResponse(Page, { props, status, headers, progressive: false });
    return new Response(await renderToString(Page, props), { status, headers });
}

export async function startServer(port = 0) {
    const server = createServer(async (req, res) => {
        try {
            const chunks: Buffer[] = [];
            let size = 0;
            for await (const chunk of req) {
                const bytes = Buffer.from(chunk);
                size += bytes.length;
                if (size > 4096) {
                    res.writeHead(413, { connection: 'close' }).end('Request too large');
                    return;
                }
                chunks.push(bytes);
            }
            const method = req.method ?? 'GET';
            const incoming = new Request('http://127.0.0.1' + req.url, {
                method, headers: req.headers['content-type'] ? { 'content-type': req.headers['content-type'] } : undefined,
                body: method === 'GET' || method === 'HEAD' ? undefined : Buffer.concat(chunks)
            });
            const result = await response(incoming);
            res.writeHead(result.status, Object.fromEntries(result.headers));
            if (result.body) await pipeline(Readable.fromWeb(result.body), res);
            else res.end();
        } catch {
            if (!res.headersSent) res.writeHead(500).end('Internal server error');
            else res.destroy();
        }
    });
    await new Promise<void>(resolve => server.listen(port, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Expected local address');
    return { origin: 'http://127.0.0.1:' + address.port, close: async () => {
        server.closeAllConnections();
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { origin } = await startServer(8000);
    console.log(origin + '/buffered');
}
