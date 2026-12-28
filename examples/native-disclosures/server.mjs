import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { h, raw, renderDocument, sequenceResponse } from 'lume-ssr';
import { DisclosurePage, staticPage, css } from './view.js';

const headers = {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'none'; base-uri 'none'"
};

const links = new Map([
    ['/plans/basic', ['Basic plan', '5 projects, email support.']],
    ['/plans/team', ['Team plan', '20 projects, team permissions.']],
    ['/help/pickup', ['Pickup hours', 'Collect at the local counter.']],
    ['/help/shipping', ['Shipping help', 'Delivery takes three to five days.']]
]);

// Local proof server. The release route is a deterministic test gate, not an app API.
const waiters = new Map();

async function streamPage(key, res) {
    const abort = new AbortController();
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    waiters.set(key, release);

    const disconnected = () => {
        if (!res.writableEnded) {
            abort.abort(Error('client disconnected'));
            release();
        }
    };
    res.once('close', disconnected);

    const response = sequenceResponse(async function* () {
        await gate;
        yield h('p', { id: 'late-status' }, 'Inventory check complete.');
    }, {
        headers,
        signal: abort.signal,
        before: () => [
            raw('<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">'),
            h('title', null, 'Native disclosures'),
            h('style', null, css),
            raw('</head><body>'),
            DisclosurePage()
        ],
        after: () => raw('</body></html>')
    });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    try {
        await pipeline(Readable.fromWeb(response.body), res);
    } finally {
        waiters.delete(key);
        res.off('close', disconnected);
    }
}

async function handle(req, res) {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/release') {
        const key = url.searchParams.get('key');
        waiters.get(key)?.();
        waiters.delete(key);
        res.writeHead(204);
        res.end();
        return;
    }
    if (url.pathname === '/stream') {
        await streamPage(url.searchParams.get('key'), res);
        return;
    }
    if (url.pathname === '/' || url.pathname === '/collision') {
        res.writeHead(200, headers);
        res.end(await staticPage(url.pathname === '/collision'));
        return;
    }

    const link = links.get(url.pathname);
    if (link) {
        res.writeHead(200, headers);
        res.end(await renderDocument({
            head: h('title', null, link[0]),
            body: h('main', null, h('h1', null, link[0]), h('p', null, link[1]),
                h('a', { href: '/' }, 'Back to disclosures'))
        }));
    } else {
        res.writeHead(404, headers);
        res.end('Not found');
    }
}

const server = createServer((req, res) => {
    handle(req, res).catch(error => {
        if (!res.destroyed) {
            if (res.headersSent) res.destroy(error);
            else {
                res.writeHead(500, headers);
                res.end('Rendering failed');
            }
        }
    });
});
server.listen(0, '127.0.0.1', () => console.log('PORT=' + server.address().port));
