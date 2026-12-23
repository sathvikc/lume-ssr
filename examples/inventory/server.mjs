import { createServer } from 'node:http';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInventoryHandler } from './app.mjs';

// An intentionally small Node adapter for the Fetch-style, buffered handler.
export async function startInventoryServer(port = 0) {
    const handle = createInventoryHandler();
    const server = createServer(async (req, res) => {
        // Fetch Request cannot represent these methods. Decline at the
        // adapter boundary rather than turning a valid HTTP request into 500.
        if (['TRACE', 'TRACK', 'CONNECT'].includes(req.method)) {
            res.writeHead(501, { 'content-type': 'text/plain; charset=utf-8' }).end('Method not implemented');
            return;
        }
        try {
            const request = new Request(new URL(req.url, 'http://127.0.0.1'), {
                method: req.method, headers: req.headers,
                ...(!['GET', 'HEAD'].includes(req.method) && { body: Readable.toWeb(req), duplex: 'half' })
            });
            const response = await handle(request);
            res.writeHead(response.status, Object.fromEntries(response.headers));
            res.end(Buffer.from(await response.arrayBuffer()));
        } catch (error) {
            console.error(error);
            if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }).end('Server error');
            else res.destroy(error);
        }
    });
    // Node dispatches CONNECT separately. This application is not a proxy.
    server.on('connect', (_req, socket) => {
        socket.end('HTTP/1.1 501 Not Implemented\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    });
    server.listen(port, '127.0.0.1');
    await once(server, 'listening');
    return { server, origin: 'http://127.0.0.1:' + server.address().port };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
    const { origin } = await startInventoryServer(8000);
    console.log('Workshop inventory at ' + origin);
}
