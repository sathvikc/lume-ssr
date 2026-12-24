import { Hono } from 'hono';
import { h, htmlResponse, renderDocument } from 'lume-ssr';

const headers = {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': "default-src 'none'; script-src 'none'",
    'cache-control': 'no-store'
};

// The framework and application own HTTP decisions; the renderer owns HTML.
export function createApp({ onRender = () => {} } = {}) {
    const app = new Hono();
    const Panel = ({ label }) => {
        onRender();
        return h('main', null, h('h1', null, label), h('a', { href: '/fragment' }, 'Fragment'));
    };
    app.get('/', c => htmlResponse(() => renderDocument({
        head: h('title', null, 'Example'),
        body: h(Panel, { label: c.req.query('label') ?? 'Example' })
    }), { headers, signal: c.req.raw.signal, progressive: false }));

    app.get('/fragment', c => htmlResponse(Panel, {
        props: { label: 'Fragment' }, headers, signal: c.req.raw.signal, progressive: false
    }));
    app.get('/empty', () => new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } }));
    app.notFound(() => new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } }));

    // Intercept only the routes whose GET representation headers are known.
    // Do not rely on HEAD being converted to GET and its body stripped later.
    return {
        fetch(request) {
            const path = new URL(request.url).pathname;
            if (request.method === 'HEAD' && (path === '/' || path === '/fragment')) {
                return new Response(null, { headers });
            }
            return app.fetch(request);
        }
    };
}
