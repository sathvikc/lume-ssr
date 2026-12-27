import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { h, renderToString, htmlResponse, sequenceResponse, Suspense } from 'lume-ssr';
import { BrokenBoundary, GoodBoundary } from './view.js';

const mode = process.argv[2];
const primary = Error('primary child failure');
const secondary = Error('secondary discarded fallback failure');
let rejectFallback, rejectBoundary, healthy, returns = 0, fallbackStarts = 0, fallbackGetterReads = 0;
const lazy = { get then() { fallbackGetterReads++; return resolve => { fallbackStarts++; resolve('unused'); }; } };
const fallback = () => {
    const eager = new Promise((_, reject) => { rejectFallback = reject; });
    // Nested and asynchronous fallback values are accepted Child inputs. No
    // fallback may be used after the synchronous child conversion fails.
    const values = [Promise.resolve([eager]), lazy];
    Object.defineProperty(values, 2, { get() { fallbackGetterReads++; return 'unused'; } });
    return values;
};
async function render(component) {
    if (mode === 'string') return await renderToString(component);
    if (mode === 'resolved' || mode === 'progressive' || mode === 'late') return await htmlResponse(component,
        { progressive: mode !== 'resolved', nonce: 'fixture' }).text();
    if (mode === 'ordered') {
        let requested = false;
        return await sequenceResponse(() => ({
            async next() {
                if (requested) return { done: true };
                requested = true;
                return { done: false, value: 'row' };
            },
            async return() { returns++; return { done: true }; }
        }), { render: component }).text();
    }
    throw Error('Unknown mode');
}
const server = createServer(async (req, res) => {
    if (req.url === '/healthy') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.write('<main>Independent request: ');
        healthy = res;
        return;
    }
    if (req.url === '/valid') {
        const body = await render(() => h(GoodBoundary, null));
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(body);
        return;
    }
    if (req.url === '/broken' && mode === 'late') {
        const gate = new Promise((_, reject) => { rejectBoundary = reject; });
        const reader = htmlResponse(() => h(Suspense, {
            fallback: 'Outer waiting',
            onError: () => h(BrokenBoundary, { fallback: fallback(), primary })
        }, gate), { nonce: 'fixture' }).body.getReader();
        const shell = await reader.read();
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.write(shell.value);
        try {
            await reader.read();
            assert.fail('expected late recovery failure');
        } catch (error) {
            assert.equal(error, primary);
            process.send({ type: 'primary', sameError: error === primary });
            res.destroy(error);
        } finally { reader.releaseLock(); }
        return;
    }
    if (req.url === '/broken') {
        try {
            await render(() => h(BrokenBoundary, { fallback: fallback(), primary }));
            assert.fail('expected child failure');
        } catch (error) {
            assert.equal(error, primary);
            res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
            res.end('Rendering failed');
            process.send({ type: 'primary', sameError: error === primary });
        }
        return;
    }
    res.writeHead(404).end();
});
process.on('message', async message => {
    if (message === 'fail') { assert.ok(rejectBoundary); rejectBoundary(Error('outer load failed')); }
    if (message === 'reject') {
        assert.ok(healthy && rejectFallback);
        rejectFallback(secondary);
        // A strict unhandled rejection terminates the baseline before this
        // independent request can finish. Do not attach a global handler.
        await new Promise(resolve => setImmediate(resolve));
        healthy.end('complete</main>');
        process.send({ type: 'survived', returns, fallbackStarts, fallbackGetterReads });
    }
    if (message === 'close') {
        server.closeAllConnections();
        server.close(() => process.disconnect());
    }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
process.send({ type: 'ready', origin: 'http://127.0.0.1:' + server.address().port });
