import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import { h, renderDocument } from 'lume-ssr';

const headers = {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': "default-src 'none'; script-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
};

function seed(file) {
    const db = new DatabaseSync(file);
    try {
        db.exec(`CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
            CREATE TABLE stock (item_id INTEGER PRIMARY KEY, quantity INTEGER NOT NULL);`);
        const item = db.prepare('INSERT INTO items VALUES (?, ?)');
        const stock = db.prepare('INSERT INTO stock VALUES (?, ?)');
        item.run(1, 'Tea & coffee');
        item.run(2, 'Filter <fine>');
        item.run(3, 'Gloves');
        item.run(4, '<script>not code</script>');
        stock.run(1, 12);
        // ID 2 deliberately has no stock record; its neighbors still render.
        stock.run(3, 0);
        stock.run(4, 7);
    } finally {
        db.close();
    }
}

function page(title, content) {
    return renderDocument({
        head: h('title', null, title),
        body: h('main', null, h('h1', null, title), content)
    });
}

async function StockRow({ item, stock, signal, run, wait }) {
    run.scheduled.push(item.id);
    // A controllable, cancellable stand-in for waiting on an async data source.
    // The actual SQLite query below is synchronous and cannot be interrupted here.
    await delay(item.id === 1 ? wait * 3 : wait, undefined, { signal });
    signal.throwIfAborted();
    run.detailQueries.push(item.id);
    const detail = stock.get(item.id);
    run.finished.push(item.id);
    return h('tr', { 'data-row': item.id }, h('th', { scope: 'row' }, item.name),
        h('td', null, detail ? detail.quantity : 'Stock unavailable'));
}

async function inventory(file, query, signal, run, wait) {
    signal.throwIfAborted();
    const db = new DatabaseSync(file, { readOnly: true });
    run.opened = true;
    try {
        signal.throwIfAborted();
        run.listQueries++;
        const items = db.prepare('SELECT id, name FROM items WHERE instr(lower(name), lower(?)) > 0 ORDER BY id LIMIT 20').all(query);
        const stock = db.prepare('SELECT quantity FROM stock WHERE item_id = ?');
        // h() invokes the row components now, not at network read time.
        // Wait for ALL started rows to settle before closing their shared handle.
        // Promise.allSettled keeps sibling failures observed even if one rejects.
        const settled = await Promise.allSettled(items.map(item => h(StockRow, {
            item, stock, signal, run, wait
        })));
        signal.throwIfAborted();
        const failed = settled.find(row => row.status === 'rejected');
        if (failed) throw failed.reason;
        const rows = settled.map(row => row.value);
        return page('SQLite inventory', [
            h('form', { method: 'get', action: '/', role: 'search' },
                h('label', { for: 'q' }, 'Search supplies'), ' ',
                h('input', { id: 'q', name: 'q', type: 'search', value: query, maxlength: 100 }), ' ',
                h('button', { type: 'submit' }, 'Search')),
            h('p', null, items.length, ' matching supplies.'),
            h('table', null, h('caption', null, 'Workshop stock'),
                h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Supply'),
                    h('th', { scope: 'col' }, 'Available'))),
                h('tbody', null, rows))
        ]);
    } finally {
        db.close();
        run.closed = true;
    }
}

// Local application, not a generic database adapter or production server.
export async function startSqliteList({ wait = 20 } = {}) {
    if (!Number.isInteger(wait) || wait < 0 || wait > 1000) throw new RangeError('Invalid wait');
    const dir = mkdtempSync(join(tmpdir(), 'lume-sqlite-'));
    const file = join(dir, 'stock.db');
    try { seed(file); } catch (error) {
        rmSync(dir, { recursive: true, force: true });
        throw error;
    }
    const runs = [];
    const pending = new Set();
    const server = createServer((req, res) => {
        function finish(status, html = '') {
            if (!res.destroyed) res.writeHead(status, headers).end(req.method === 'HEAD' ? '' : html);
        }
        async function handle() {
            let url;
            try { url = new URL(req.url, 'http://127.0.0.1'); }
            catch { return finish(400, 'Bad request'); }
            if (url.pathname !== '/') return finish(404, 'Not found');
            if (req.method !== 'GET' && req.method !== 'HEAD') {
                res.setHeader('allow', 'GET, HEAD');
                return finish(405, 'Method not allowed');
            }
            const queries = url.searchParams.getAll('q');
            const query = queries[0] ?? '';
            if (queries.length > 1 || query.length > 100) return finish(400, 'Invalid search');
            // GET header metadata is stable; HEAD performs no database queries.
            if (req.method === 'HEAD') return finish(200);
            const run = {
                opened: false, closed: false, disconnected: false, complete: false,
                listQueries: 0, scheduled: [], detailQueries: [], finished: []
            };
            if (runs.length === 100) runs.shift();
            runs.push(run);
            const controller = new AbortController();
            const close = () => {
                if (!res.writableFinished) {
                    run.disconnected = true;
                    controller.abort();
                }
            };
            res.once('close', close);
            try {
                const html = await inventory(file, query, controller.signal, run, wait);
                if (!controller.signal.aborted && !res.destroyed) {
                    finish(200, html);
                    run.complete = true;
                }
            } catch {
                // Buffered rendering keeps this status decision before headers.
                if (!controller.signal.aborted) finish(500, 'Inventory unavailable');
            } finally {
                res.off('close', close);
            }
        }
        const task = handle();
        pending.add(task);
        task.then(() => pending.delete(task), error => {
            pending.delete(task);
            res.destroy(error);
        });
    });
    server.on('connect', (_req, socket) => {
        socket.end('HTTP/1.1 405 Method Not Allowed\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    });
    try {
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
    } catch (error) {
        rmSync(dir, { recursive: true, force: true });
        throw error;
    }
    let closing;
    async function shutdown() {
        try {
            await new Promise((resolve, reject) => {
                server.close(error => error ? reject(error) : resolve());
                server.closeAllConnections();
            });
        } finally {
            await Promise.allSettled([...pending]);
            rmSync(dir, { recursive: true, force: true });
        }
    }
    return {
        origin: 'http://127.0.0.1:' + server.address().port,
        runs,
        close() { return closing ??= shutdown(); }
    };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
    const app = await startSqliteList();
    console.log(app.origin);
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => {
        await app.close();
    });
}
