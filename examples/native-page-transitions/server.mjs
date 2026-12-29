import { createServer } from 'node:http';
import { h, renderDocument } from 'lume-ssr';

const baseCSS = `
* { box-sizing: border-box; }
body { margin: 0; background: #f5f2eb; color: #1c2b25; font: 18px/1.5 system-ui, sans-serif; }
main { max-width: 760px; margin: auto; padding: 24px; }
h1 { line-height: 1.1; } a { color: #075a44; } a:focus-visible { outline: 3px solid #ad5700; outline-offset: 4px; }
article { padding: 20px; background: white; border: 1px solid #cdc9bf; border-radius: 12px; }
.art { display: grid; place-items: center; background: #d9ede3; color: #1d513e; border-radius: 10px; width: 100%; max-width: 200px; height: 100px; font-size: 48px; }
.detail .art { max-width: 480px; height: 200px; font-size: 88px; margin-block: 24px; }
`;

const transitionCSS = `
@media (prefers-reduced-motion: no-preference) {
    @view-transition { navigation: auto; }
    :root { view-transition-name: none; }
    .art { view-transition-name: stock-card; }
    ::view-transition-group(stock-card) { animation-duration: 280ms; }
    ::view-transition-old(stock-card) { display: none; }
    ::view-transition-new(stock-card) { animation: none; mix-blend-mode: normal; }
}
`;

function art() {
    return h('div', { class: 'art', 'aria-hidden': 'true' }, '☕');
}

async function page(path) {
    const detail = path === '/mug' || path === '/plain';
    const heading = detail ? 'Stoneware mug' : 'Inventory';
    return renderDocument({
        head: [
            h('title', null, heading),
            h('link', { rel: 'stylesheet', href: path === '/plain' ? '/plain.css' : '/style.css' })
        ],
        body: h('main', { class: detail ? 'detail' : 'list' },
            h('h1', null, heading),
            detail ? [
                h('a', { href: '/' }, 'Back to inventory'),
                art(),
                h('p', null, 'Stoneware, 350 ml. Six in stock.')
            ] : [
                h('p', null, 'Browse the stock list.'),
                h('article', null, art(), h('h2', null, 'Stoneware mug'),
                    h('a', { href: '/mug' }, 'View mug')),
                h('p', null, h('a', { href: '/plain' }, 'View without transition'))
            ])
    });
}

const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://127.0.0.1').pathname;
    const headers = {
        'content-security-policy': "default-src 'none'; style-src 'self'; script-src 'none'; base-uri 'none'; object-src 'none'",
        'cache-control': 'no-cache'
    };
    if (path === '/style.css' || path === '/plain.css') {
        res.writeHead(200, { ...headers, 'content-type': 'text/css; charset=utf-8' });
        res.end(baseCSS + (path === '/style.css' ? transitionCSS : ''));
    } else if (['/', '/mug', '/plain'].includes(path)) {
        res.writeHead(200, { ...headers, 'content-type': 'text/html; charset=utf-8' });
        res.end(await page(path));
    } else {
        res.writeHead(404, { ...headers, 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not found');
    }
});

server.listen(0, '127.0.0.1', () => console.log('PORT=' + server.address().port));
