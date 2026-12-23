import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { CartBody } from './dist/cart.js';
import { renderToString } from 'lume-ssr/render';
import { items, oldItems } from './fixture.mjs';

const entry = new URL('./', import.meta.url);
const imports = JSON.stringify({imports: {
  'lume-ssr': '/vendor/index.js',
  'lume-ssr/jsx-runtime': '/vendor/jsx-runtime.js',
  'lume-ssr/render': '/vendor/core/render.js'
}});
const importMapHash = createHash('sha256').update(imports).digest('base64');
const headers = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self' 'sha256-" + importMapHash + "'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
  'X-Content-Type-Options': 'nosniff'
};
const render = async (items) => await renderToString(CartBody, {items});

async function page(res, {script = false, bundled = false, cartItems = []} = {}) {
  const body = await render(cartItems);
  const scripts = bundled ? '<script type="module" src="/client.bundle.js"></script>' : script ? '<script type="importmap">' + imports + '</script><script type="module" src="/client.js"></script>' : '';
  res.writeHead(200, {...headers, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store'});
  res.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Cart demo</title>'
    + scripts + '</head><body><main><h1>Shop</h1><details open><summary id="cart-trigger">Cart</summary><div id="cart-body">'
    + body + '</div><p id="cart-status" role="status"></p><button id="cart-refresh" hidden type="button">Refresh cart</button><a id="full-cart" href="/cart">Open full cart</a></details></main></body></html>');
}

const modules = new Map();
const allowModule = /^\/vendor\/(?:index|jsx-runtime|core\/(?:jsx|render|registration|async|utils|plugins|stream|a11y))\.js$/;
async function moduleAsset(path) {
  if (modules.has(path)) return modules.get(path);
  const relative = path === '/client.bundle.js' ? 'dist/client.bundle.js' : path === '/client.js' ? 'client.js'
    : path === '/cart.js' ? 'dist/cart.js'
    : 'node_modules/lume-ssr/src/' + path.slice('/vendor/'.length);
  const bytes = await readFile(new URL(relative, entry));
  const asset = {bytes, br: brotliCompressSync(bytes), gz: gzipSync(bytes)};
  modules.set(path, asset);
  return asset;
}

export async function startServer() {
  const requests = [];
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const path = url.pathname;
      requests.push({path, query: url.search});
      if (path === '/demo') return await page(res, {script: true});
      if (path === '/bundled') return await page(res, {bundled: true});
      if (path === '/static') return await page(res);
      if (path === '/favicon.ico') { res.writeHead(204); return res.end(); }
      if (path === '/cart' || path === '/shop') return await page(res, {cartItems: items});
      if (path === '/expected') {
        res.writeHead(200, {...headers, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store'});
        return res.end(await render(items));
      }
      if (path === '/api/cart') {
        const scenario = url.searchParams.get('scenario');
        const attempt = Number(url.searchParams.get('attempt'));
        const delay = scenario === 'race' ? (attempt === 1 ? 900 : 35) : (attempt === 1 ? 500 : 35);
        await new Promise(resolve => setTimeout(resolve, delay));
        if (res.destroyed) return;
        const fail = scenario === 'failure' && attempt === 1;
        const malformed = scenario === 'malformed' && attempt === 1;
        const data = scenario === 'race' && attempt === 1 ? oldItems : items;
        res.writeHead(fail ? 503 : 200, {...headers, 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store'});
        return res.end(JSON.stringify(fail ? {error: 'Unavailable'} : malformed ? [{id:'bad', name:42, quantity:0}] : data));
      }
      if (path === '/client.js' || path === '/cart.js' || path === '/client.bundle.js' || allowModule.test(path)) {
        const asset = await moduleAsset(path);
        const accept = String(req.headers['accept-encoding']);
        const enc = accept.includes('br') ? 'br' : accept.includes('gzip') ? 'gzip' : '';
        const bytes = enc === 'br' ? asset.br : enc === 'gzip' ? asset.gz : asset.bytes;
        res.writeHead(200, {...headers, 'Content-Type': 'text/javascript; charset=utf-8',
          'Cache-Control': 'no-store', 'Vary': 'Accept-Encoding', 'Content-Length': bytes.length,
          ...(enc ? {'Content-Encoding': enc} : {})});
        return res.end(bytes);
      }
      res.writeHead(404, {'Content-Type': 'text/plain'}); res.end('Not found');
    } catch (error) {
      if (!res.headersSent) res.writeHead(500, {'Content-Type': 'text/plain'});
      res.end('Server error'); console.error(error);
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  return {
    origin, requests,
    async close() { await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }); },
    sizes() { return [...modules].map(([path, a]) => ({path, raw: a.bytes.length, gzip: a.gz.length, brotli: a.br.length})); }
  };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await startServer();
  console.log(server.origin);
}
