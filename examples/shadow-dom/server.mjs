import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { h, htmlResponse, renderToString } from 'lume-ssr';
import { Cards } from './build/view.js';

function gate() {
    let release;
    const promise = new Promise(resolve => { release = resolve; });
    return { promise, release };
}

export async function startServer() {
    const west = gate(), upgrade = gate();
    const assets = new Map(await Promise.all(['card.css','page.css','upgrade.js'].map(async file =>
        ['/' + file, await readFile(new URL(file, import.meta.url))])));
    const server = createServer(async (req, res) => {
        const url = new URL(req.url,'http://localhost'), path = url.pathname;
        try {
            if (assets.has(path)) {
                if (path === '/upgrade.js') await upgrade.promise;
                res.writeHead(200, { 'content-type': path.endsWith('.css') ? 'text/css' : 'text/javascript' });
                res.end(assets.get(path));
                return;
            }
            const nonce = randomBytes(16).toString('hex');
            const progressive = path === '/progressive' || path === '/blocked';
            const script = path === '/progressive' ? "'nonce-" + nonce + "'" : path === '/enhanced' ? "'self'" : "'none'";
            const headers = {
                'content-type': 'text/html; charset=utf-8',
                'content-security-policy': "default-src 'none'; script-src " + script + "; style-src 'self'" +
                    (progressive ? " 'unsafe-inline'" : "") + "; form-action 'self'; base-uri 'none'"
            };
            if (path === '/receipt') {
                res.writeHead(200, headers);
                res.end(await renderToString(h('main', null, h('h1', null, 'Request received'),
                    h('p', null, url.searchParams.get('card'), ': ', url.searchParams.get('units')))));
                return;
            }
            if (!['/','/resolved','/progressive','/blocked','/enhanced','/closed'].includes(path)) {
                res.writeHead(404, headers); res.end('Not found'); return;
            }
            const props = { closed: path === '/closed', enhance: path === '/enhanced',
                deferred: progressive ? west.promise : path === '/resolved' ? Promise.resolve('West stock ready') : undefined };
            if (progressive || path === '/resolved') {
                const response = htmlResponse(Cards, { props, progressive, nonce, headers });
                const reader = response.body.getReader();
                res.once('close', () => { if (!res.writableEnded) reader.cancel().catch(() => {}); });
                for (;;) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    if (!res.headersSent) res.writeHead(response.status, Object.fromEntries(response.headers));
                    res.write(value);
                }
                res.end();
            } else {
                res.writeHead(200, headers);
                res.end(await renderToString(Cards, props));
            }
        } catch {
            if (!res.headersSent) res.writeHead(500);
            res.end('Example failed');
        }
    });
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    return { origin:'http://127.0.0.1:' + server.address().port, west, upgrade,
        close: async () => { west.release('West stock ready'); upgrade.release(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const app = await startServer();
    console.log(app.origin);
    console.log('Open /progressive or /enhanced, then press Enter to finish loading.');
    process.stdin.once('data', () => {
        app.west.release('West stock ready');
        app.upgrade.release();
        process.stdin.pause();
    });
}
