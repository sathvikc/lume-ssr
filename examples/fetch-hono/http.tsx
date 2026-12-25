/** @jsxImportSource lume-ssr */
import { Hono } from 'hono';
import { setCookie } from 'hono/cookie';
import { compress } from 'hono/compress';
import { serve } from '@hono/node-server';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { htmlResponse, renderDocument, renderToString, Suspense } from 'lume-ssr';
import { HonoWidget } from './hono-widget.js';

type Side = 'first' | 'second';
type Options = {
    load?: (label: string, side: Side, signal: AbortSignal) => Promise<string>;
    prepare?: (label: string, signal: AbortSignal) => string | Promise<string>;
    onRender?: (label: string) => void;
    onError?: (error: Error) => void;
};

const headers = (nonce?: string) => ({
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'content-security-policy': nonce
        ? `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; base-uri 'none'`
        : "default-src 'none'; script-src 'none'; base-uri 'none'"
});

export function createHttpApp({
    load = async (label, side, signal) => {
        signal.throwIfAborted();
        return label + ' ' + side;
    },
    prepare = label => label,
    onRender = () => {},
    onError = () => {}
}: Options = {}) {
    const app = new Hono<{ Variables: { label: string } }>();
    app.use('*', async (c, next) => {
        const label = c.req.query('label') ?? 'Workshop';
        c.set('label', label);
        c.header('x-before', 'request');
        // These are fictional demonstration cookies, not session/auth tokens.
        setCookie(c, 'view', 'report', { path: '/', sameSite: 'Lax' });
        await next();
        c.header('x-after', 'response');
        setCookie(c, 'preview', 'demo', { path: '/', httpOnly: true });
    });
    // Compression can change when decoded body bytes reach the reader.
    app.use('/compressed', compress({ encoding: 'gzip' }));
    const pages = ['/buffered', '/resolved', '/progressive', '/compressed', '/fatal'];
    // Hono dispatches HEAD through GET. Short-circuit before any rendering,
    // while still running the middleware that supplies response metadata.
    app.use('*', async (c, next) => {
        if (c.req.raw.method === 'HEAD' && pages.includes(c.req.path)) {
            const nonce = c.req.path === '/buffered' || c.req.path === '/resolved' ? undefined : randomBytes(16).toString('hex');
            return c.body(null, 202, headers(nonce));
        }
        await next();
    });
    app.onError((error, c) => {
        onError(error);
        return c.text('Render failed before returning a response.', 500);
    });

    function Page({ label, signal, fatal }: { label: string; signal: AbortSignal; fatal: boolean }) {
        onRender(label);
        const recover = () => <p role="status">This section is unavailable.</p>;
        return renderDocument({
            head: <title>{prepare(label, signal)}</title>,
            body: <main>
                <h1>{label}</h1>
                <section id="first"><Suspense fallback={<p>Waiting first</p>} onError={fatal ? () => { throw Error('Recovery failed'); } : recover}>
                    <p>{load(label, 'first', signal)}</p>
                </Suspense></section>
                <section id="second"><Suspense fallback={<p>Waiting second</p>} onError={recover}>
                    <p>{load(label, 'second', signal)}</p>
                </Suspense></section>
            </main>
        });
    }
    for (const path of pages) {
        app.get(path, async c => {
            const label = c.var.label;
            const signal = c.req.raw.signal;
            const props = { label, signal, fatal: path === '/fatal' };
            if (path === '/buffered') {
                // Await the entire page while Hono still owns status/error handling.
                return c.html(await renderToString(Page, props), 202, headers());
            }
            const progressive = path !== '/resolved';
            const nonce = progressive ? randomBytes(16).toString('hex') : undefined;
            const status = 202;
            const response = htmlResponse(Page, { props, signal, nonce, progressive, status, headers: headers(nonce) });
            // Preserve Hono's prepared headers without reading the stream.
            if (!response.body) throw Error("Expected HTML response body");
            return c.body(response.body, { status, headers: response.headers });
        });
    }
    app.get('/context-status', c => {
        c.status(202);
        // Negative control: c.status() does not set a separately created Response.
        return htmlResponse(() => <p>Context status</p>, { progressive: false, headers: headers() });
    });
    app.get('/hono-jsx', c => c.html(HonoWidget({ label: c.var.label })));
    app.get('/empty', c => c.body(null, 204, { 'cache-control': 'no-store' }));
    app.notFound(c => c.text('Not found', 404));
    return app;
}

export function startHttpServer(app = createHttpApp(), port = 0) {
    // Keep Node's native Fetch globals for a direct Fetch comparison.
    return serve({ fetch: app.fetch, port, hostname: '127.0.0.1', overrideGlobalObjects: false });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    startHttpServer(createHttpApp(), 8000);
    console.log('http://127.0.0.1:8000/progressive');
}
