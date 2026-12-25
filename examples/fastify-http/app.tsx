import Fastify, { type FastifyReply } from 'fastify';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { htmlResponse, renderDocument, Suspense, type Child } from 'lume-ssr';

type Side = 'stock' | 'delivery';
type Options = {
    prepare?: (label: string, signal: AbortSignal) => string | Promise<string>;
    load?: (label: string, side: Side, signal: AbortSignal) => Promise<string>;
    recover?: (error: unknown) => Child;
};

function headers(nonce?: string) {
    return {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'content-security-policy': nonce
            ? `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'`
            : "default-src 'none'; script-src 'none'"
    };
}

// Keep the application's cooperative work alive until the response finishes,
// not merely until the incoming GET request has been read.
function responseSignal(reply: FastifyReply) {
    const controller = new AbortController();
    reply.raw.once('close', () => {
        if (!reply.raw.writableFinished || reply.raw.statusCode >= 500) {
            controller.abort(new Error('Response stopped'));
        }
    });
    return AbortSignal.any([reply.request.signal, controller.signal]);
}

export function createApp({
    prepare = label => label,
    load = async (_label, side, signal) => {
        await delay(side === 'stock' ? 250 : 100, undefined, { signal });
        return side === 'stock' ? 'In stock' : 'Available tomorrow';
    },
    recover = () => <p role="status">Unable to load this section.</p>
}: Options = {}) {
    const app = Fastify({ exposeHeadRoutes: false });
    const route = (request: { query: { label?: string } }) => request.query.label ?? 'Supply status';
    function Page({ label, signal }: { label: string; signal: AbortSignal }) {
        return renderDocument({
            head: <title>{prepare(label, signal)}</title>,
            body: <main>
                <h1>{label}</h1>
                <section id="stock"><h2>Stock</h2>
                    <Suspense fallback={<p>Loading stock…</p>} onError={recover}>
                        <p>{load(label, 'stock', signal)}</p>
                    </Suspense>
                </section>
                <section id="delivery"><h2>Delivery</h2>
                    <Suspense fallback={<p>Loading delivery…</p>} onError={recover}>
                        <p>{load(label, 'delivery', signal)}</p>
                    </Suspense>
                </section>
                <p><a href="/buffered">Read without scripts</a></p>
            </main>
        });
    }
    const query = { type: 'object', properties: { label: { type: 'string', minLength: 1, maxLength: 120 } } };
    for (const path of ['/report', '/buffered']) {
        const progressive = path === '/report';
        app.head(path, { schema: { querystring: query } }, (_request, reply) =>
            reply.headers(headers(progressive ? randomBytes(18).toString('base64') : undefined)).send());
        app.get<{ Querystring: { label?: string } }>(path, { schema: { querystring: query } },
            (request, reply) => {
                const nonce = progressive ? randomBytes(18).toString('base64') : undefined;
                const signal = responseSignal(reply);
                // Fastify directly sends the standard Response; no raw socket
                // writes, bridge, stream conversion or manually locked reader.
                return reply.send(htmlResponse(Page, {
                    props: { label: route(request), signal }, signal, nonce, progressive,
                    headers: headers(nonce)
                }));
            });
    }
    app.setErrorHandler((error, _request, reply) => {
        const code = error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number'
            ? error.statusCode : 500;
        const status = code >= 400 && code < 500 ? code : 500;
        return reply.code(status).headers(headers()).type('text/plain; charset=utf-8')
            .send(status === 400 ? 'Invalid request' : 'Unable to render report.');
    });
    return app;
}
