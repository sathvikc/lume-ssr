import express, { type ErrorRequestHandler, type Request, type Response } from 'express';
import compression from 'compression';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { renderDocument, renderToString, renderToStream, Suspense, type Child } from 'lume-ssr';

import { RequestPage, initialValues, readValues, formStyles } from './form.js';

type Ticket = { label: string; count: number };
export type CompressionMode = 'off' | 'default' | 'flush';
type Options = {
    compressionMode?: CompressionMode;
    prepare?: (queue: string, signal: AbortSignal) => string | Promise<string>;
    load?: (queue: string, signal: AbortSignal) => Promise<Ticket[]>;
    recover?: (error: unknown) => Child;
    formStatus?: (signal: AbortSignal) => Promise<string>;
};

const htmlHeaders = {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
};

function policy(nonce?: string, form = false) {
    const script = nonce ? `script-src 'nonce-${nonce}'` : "script-src 'none'";
    const style = form
        ? nonce ? "; style-src 'self' 'unsafe-inline'" : "; style-src 'self'"
        : nonce ? "; style-src 'unsafe-inline'" : '';
    return "default-src 'none'; " + script + style + (form ? "; form-action 'self'" : '');
}

function headers(res: Response, nonce?: string, form = false) {
    return res.status(200).set({ ...htmlHeaders, 'content-security-policy': policy(nonce, form) });
}

// This is an application-owned Node HTTP lifecycle, not part of Lume SSR.
async function withDisconnect(res: Response, work: (signal: AbortSignal) => Promise<void>) {
    const controller = new AbortController();
    const close = () => {
        if (!res.writableFinished) controller.abort(new Error('Client disconnected'));
    };
    res.once('close', close);
    try {
        if (res.destroyed) return;
        await work(controller.signal);
    } catch (error) {
        if (controller.signal.aborted || res.destroyed) return;
        // Stop cooperative application work as well as rendering on error.
        controller.abort(error);
        throw error;
    } finally {
        res.off('close', close);
    }
}

async function sendStream(res: Response, stream: ReadableStream<Uint8Array>, signal: AbortSignal, nonce: string, flush: boolean, form = false) {
    const reader = stream.getReader();
    try {
        // Read before setting headers. A failed shell can still be a clean 500.
        let part = await reader.read();
        if (signal.aborted || res.destroyed) return;
        headers(res, nonce, form);
        while (!part.done) {
            const ready = res.write(part.value);
            // Express compression queues a codec flush, not a network guarantee.
            if (flush) res.flush();
            if (!ready) await once(res, 'drain', { signal });
            part = await reader.read();
            if (signal.aborted || res.destroyed) return;
        }
        res.end();
    } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
    }
}

export function createApp({
    compressionMode = 'off',
    prepare = queue => queue,
    load = async (_queue, signal) => {
        await delay(250, undefined, { signal });
        return [{ label: 'Open & ready', count: 8 }, { label: 'Waiting <review>', count: 5 }];
    },
    recover = () => <p role="status">Unable to load counts.</p>,
    formStatus = async signal => {
        await delay(250, undefined, { signal });
        return 'Available for preview';
    }
}: Options = {}) {
    const app = express();
    app.disable('x-powered-by');
    app.disable('etag');
    if (compressionMode !== 'off') app.use(compression());
    app.use((_req, res, next) => { res.set('cache-control', 'no-store'); next(); });
    const Counts = async ({ queue, signal }: { queue: string; signal: AbortSignal }) => {
        const tickets = await load(queue, signal);
        return <ul>{tickets.map(ticket => <li>{ticket.label}: {ticket.count}</li>)}</ul>;
    };
    const Page = ({ queue, signal }: { queue: string; signal: AbortSignal }) => renderDocument({
        head: [<title>{prepare(queue, signal)}</title>],
        body: [
            <main>
                <h1>{queue}</h1>
                <Suspense fallback={<p role="status">Loading counts…</p>} onError={recover}>
                    <Counts queue={queue} signal={signal} />
                </Suspense>
                <p><a href="/buffered">Read without scripts</a> · <a href="/report">Stream counts</a></p>
            </main>
        ]
    });
    const getQueue = (value: unknown) => value === undefined
        ? 'Support queue'
        : typeof value === 'string' && value.length > 0 && value.length <= 120 ? value : null;

    // Explicit HEAD routes come first; neither invokes the page or loads data.
    app.head(['/buffered', '/report'], (req, res) => {
        if (getQueue(req.query.queue) === null) {
            res.status(400).set('cache-control', 'no-store').end();
            return;
        }
        headers(res, req.path === '/report' ? randomBytes(18).toString('base64') : undefined).end();
    });

    app.get('/buffered', async (req, res) => {
        const queue = getQueue(req.query.queue);
        if (queue === null) { res.status(400).type('text').send('Invalid queue'); return; }
        await withDisconnect(res, async signal => {
            const html = await renderToString(Page, { queue, signal });
            if (!signal.aborted && !res.destroyed) headers(res).send(html);
        });
    });

    app.get('/report', async (req, res) => {
        const queue = getQueue(req.query.queue);
        if (queue === null) { res.status(400).type('text').send('Invalid queue'); return; }
        await withDisconnect(res, async signal => {
            const nonce = randomBytes(18).toString('base64');
            // A function, not an evaluated Page, lets Suspense register its work.
            const stream = renderToStream(Page, { queue, signal }, { signal, nonce });
            await sendStream(res, stream, signal, nonce, compressionMode === 'flush');
        });
    });

    app.get('/form.css', (_req, res) => { res.type('text/css').send(formStyles); });
    app.head('/form', (req, res) => {
        headers(res, req.query.buffered === '1' ? undefined : randomBytes(18).toString('base64'), true).end();
    });
    app.get('/form', async (req, res) => {
        await withDisconnect(res, async signal => {
            const page = () => RequestPage({ values: initialValues, status: formStatus(signal) });
            if (req.query.buffered === '1') {
                const html = await renderToString(page);
                if (!signal.aborted && !res.destroyed) headers(res, undefined, true).send(html);
                return;
            }
            const nonce = randomBytes(18).toString('base64');
            await sendStream(res, renderToStream(page, {}, { signal, nonce }), signal, nonce, compressionMode === 'flush', true);
        });
    });
    app.post('/form/preview', express.urlencoded({ extended: false, limit: '4kb', parameterLimit: 10 }), async (req: Request, res: Response) => {
        const values = readValues(req.body);
        if (!values) { res.status(400).type('text').send('Invalid preview'); return; }
        const html = await renderToString(RequestPage, { values, status: 'Preview only; not saved.' });
        headers(res, undefined, true).send(html);
    }, ((error, _req, res, next) => {
        if (error.status === 413) { res.status(413).type('text').send('Preview too large'); return; }
        if (error.status === 400) { res.status(400).type('text').send('Invalid preview'); return; }
        next(error);
    }) satisfies ErrorRequestHandler);

    app.get('/empty', (_req, res) => { res.status(204).set('cache-control', 'no-store').end(); });
    app.use((_req, res) => { res.status(404).type('text').send('Not found'); });
    const onError: ErrorRequestHandler = (error, _req, res, next) => {
        if (res.headersSent) { next(error); return; } // Express closes the partial response.
        res.status(500).set('cache-control', 'no-store').type('text').send('Unable to render report.');
    };
    app.use(onError);
    return app;
}
