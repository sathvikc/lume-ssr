import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { renderToString, h, Fragment, raw, renderDocument } from 'lume-ssr';
import { CartResults } from './build/lume/view.js';
import { cartFor } from './fixtures.mjs';

const here = new URL('./', import.meta.url);
const require = createRequire(import.meta.url);
const lumeRoot = new URL('./', pathToFileURL(require.resolve('lume-ssr/jsx-runtime')));
const own = path => new URL(path, here);
const privateData = { 'cache-control': 'private, no-store', vary: 'Cookie' };

const modes = {
    lume: 'lume', json: 'json-dom', fragment: 'fragment'
};
const baseAssets = Object.fromEntries(
    ['loader', 'lume', 'json-dom', 'fragment', 'controller'].map(x => [x + '.mjs', own(x + '.mjs')])
);
baseAssets['lume-view.js'] = own('build/lume/view.js');
for (const name of ['jsx-runtime.js', 'core/async.js', 'core/jsx.js', 'core/plugins.js',
    'core/registration.js', 'core/render.js', 'core/utils.js']) {
    baseAssets['lume/' + name] = new URL(name, lumeRoot);
}

const baseImports = {
    'lume-ssr/render': '/assets/lume/core/render.js',
    'lume-ssr/jsx-runtime': '/assets/lume/jsx-runtime.js'
};
const renderCart = data => renderToString(CartResults, data);

function queryOf(url) {
    return (url.searchParams.get('q') || '').slice(0, 80).trim();
}

async function page(mode, module, imports, { cart, query = '', enhanced = false, status = 200, extraHead = '' } = {}) {
    const importMap = JSON.stringify({ imports });
    const hash = createHash('sha256').update(importMap).digest('base64');
    const csp = "default-src 'none'; script-src 'self' 'sha256-" + hash +
        "'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
    // Every control that can have keyboard focus is outside the replaced results.
    const filters = h('form', { id: 'cart-filter', action: '/cart', method: 'get' },
        h('input', { type: 'hidden', name: 'mode', value: mode }),
        h('label', { for: 'q' }, 'Filter cart'),
        h('input', { id: 'q', name: 'q', value: query, maxlength: 80 }),
        h('button', { type: 'submit' }, 'Filter'));
    const body = h('main', null,
        h('h1', null, 'Workshop cart'),
        h('p', null, 'Fictional items. Choose ', h('a', { href: '/choose/a' }, 'demo A'),
            ' or ', h('a', { href: '/choose/b' }, 'demo B'), '.'),
        h('details', { id: 'cart', open: !enhanced, 'data-module': module },
            h('summary', { id: 'cart-trigger' }, 'Cart'),
            filters,
            h('p', { id: 'cart-status', role: 'status' }, ''),
            h('div', { id: 'cart-results' }, cart || h('p', null, 'View the cart to check its current contents.')),
            h('a', { id: 'full-cart', href: '/cart?' + new URLSearchParams({ mode }) }, 'View full cart')),
        h('nav', { 'aria-label': 'Examples' },
            ...Object.keys(modes).map(name => h('p', null, h('a', { href: '/?' + new URLSearchParams({ mode: name }) }, name))),
            h('p', null, h('a', { href: '/static' }, 'No enhancement'))));
    // importMap contains only application constants, not request input.
    const scripts = enhanced ? '<script type="importmap">' + importMap +
        '</script><script type="module" src="/assets/loader.mjs"></script>' : '';
    return { status, headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': csp,
        'x-content-type-options': 'nosniff', ...(enhanced ? { 'cache-control': 'public, max-age=60' } : privateData) },
        html: await renderDocument({ head: h(Fragment, null, h('title', null, 'Workshop cart'), extraHead), body, scripts }) };
}

// Loopback demo adapter. Additional variants are solely for the benchmark,
// not an extension API or runtime feature of the library.
export async function startDemo({ variants = {}, assets = {}, imports = {} } = {}) {
    const allModes = { ...modes, ...Object.fromEntries(Object.entries(variants).map(([name, variant]) => [name, variant.module])) };
    const routes = { ...baseAssets, ...assets };
    const importMap = { ...baseImports, ...imports };
    const loaded = new Map();
    const events = [];
    async function asset(path) {
        if (!loaded.has(path)) {
            const raw = await readFile(routes[path]);
            loaded.set(path, { raw, br: brotliCompressSync(raw), gz: gzipSync(raw) });
        }
        return loaded.get(path);
    }

    const server = createServer(async (req, res) => {
        try {
            const url = new URL(req.url || '/', 'http://127.0.0.1');
            if (req.method !== 'GET' && req.method !== 'HEAD') {
                res.writeHead(405, { allow: 'GET, HEAD' }); return res.end();
            }
            const method = req.method;
            function send(status, headers, body = '') {
                res.writeHead(status, headers); res.end(method === 'HEAD' ? '' : body);
            }
            const mode = Object.hasOwn(allModes, url.searchParams.get('mode')) ? url.searchParams.get('mode') : 'lume';
            const path = url.pathname;
            if (path === '/favicon.ico') return send(204, {});
            if (path === '/choose/a' || path === '/choose/b') {
                return send(303, { location: '/', 'set-cookie': 'demo_cart=' + path.at(-1) + '; Path=/; HttpOnly; SameSite=Lax',
                    ...privateData });
            }
            if (path.startsWith('/assets/')) {
                const name = path.slice('/assets/'.length);
                if (!Object.hasOwn(routes, name)) return send(404, {});
                const value = await asset(name);
                const accept = String(req.headers['accept-encoding']);
                const enc = accept.includes('br') ? 'br' : accept.includes('gzip') ? 'gzip' : '';
                const bytes = enc === 'br' ? value.br : enc === 'gzip' ? value.gz : value.raw;
                events.push({ path, kind: 'asset', encoded: bytes.length });
                return send(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=3600',
                    'x-content-type-options': 'nosniff', vary: 'Accept-Encoding', 'content-length': bytes.length,
                    ...(enc ? { 'content-encoding': enc } : {}) }, bytes);
            }
            if (path === '/' || path === '/static') {
                // The shell is cookie-independent and never represents unknown
                // cart contents as an empty cart. No Set-Cookie in this response.
                const result = await page(mode, allModes[mode], importMap, { enhanced: path === '/', extraHead: variants[mode]?.head });
                if (path === '/static') result.headers['cache-control'] = 'public, max-age=60';
                return send(result.status, result.headers, result.html);
            }
            const query = queryOf(url);
            const data = cartFor(req.headers.cookie, query);
            const renderer = variants[mode]?.render || renderCart;
            if (path === '/cart') {
                const result = await page(mode, allModes[mode], importMap, {
                    cart: data ? raw(await renderer(data)) : h('p', null, 'Choose a demo to view the cart.'),
                    query, status: data ? 200 : 401
                });
                // Both server and browser use the selected local renderer for this fixture.
                return send(result.status, result.headers, result.html);
            }
            if (path !== '/api/cart' && path !== '/fragment/cart') return send(404, {});
            events.push({ path, query, kind: 'request' });
            if (!data) return send(401, privateData, 'Choose a demo');
            // Controlled local delay; the response-close listener stops timer
            // work if the browser disconnects, rather than assuming abort alone.
            const alive = await new Promise(resolve => {
                const close = () => { clearTimeout(timer); events.push({ path, query, kind: 'disconnect' }); resolve(false); };
                const timer = setTimeout(() => { res.off('close', close); resolve(true); }, query === 'slow' ? 650 : 55);
                res.once('close', close);
            });
            if (!alive || res.destroyed) return;
            if (query === 'fail') return send(503, privateData, 'Temporarily unavailable');
            events.push({ path, query, kind: 'complete' });
            if (path === '/api/cart') return send(200, { ...privateData, 'content-type': 'application/json; charset=utf-8' }, JSON.stringify(data));
            return send(200, { ...privateData, 'content-type': 'text/html; charset=utf-8', 'x-cart-fragment': '1' },
                await renderer(data));
        } catch {
            if (!res.headersSent) res.writeHead(500, privateData);
            res.end('Server error');
        }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return {
        origin: 'http://127.0.0.1:' + server.address().port, events,
        async close() { await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }); }
    };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    console.log((await startDemo()).origin);
}
