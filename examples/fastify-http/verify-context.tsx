// Node-specific application-scope probe; no ambient-context API in Lume SSR.
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { setImmediate as turn } from 'node:timers/promises';
import Fastify from 'fastify';
import { h, htmlResponse, renderDocument, Suspense, type Child } from 'lume-ssr';

type Context = Readonly<{ tenant: string; locale: string; requestId: string }>;
type Mode = 'ambient' | 'bound-lazy' | 'bound-await' | 'explicit';
const storage = new AsyncLocalStorage<Context>();
const context = (id: string, locale: string): Context =>
    Object.freeze({ tenant: 'demo-' + id, locale, requestId: 'request-' + id });
const scope = (value = storage.getStore()) =>
    value ? [value.tenant, value.locale, value.requestId].join('/') : 'no-scope';
const first = context('alpha', 'en-US'), second = context('beta', 'fr-FR');
function deferred() {
    let resolve!: () => void, reject!: (error: unknown) => void;
    const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
    // Fixture-owned gates may be abandoned by a cancelled stream.
    promise.catch(() => {});
    return { promise, resolve, reject };
}
function scenario(owner: Context, transport: Context, mode: Mode, progressive = true) {
    return {
        owner, transport, mode, progressive, ready: deferred(), failed: deferred(), take: deferred(),
        started: deferred(), stopped: deferred(), events: [] as [string, string][],
        nonce: randomBytes(18).toString('base64'), controller: new AbortController(), writes: 0,
        recovery: 0, lazy: 0
    };
}
type Scenario = ReturnType<typeof scenario>;
function response(item: Scenario) {
    return storage.run(item.owner, () => {
        const record = (name: string) => item.events.push([name, scope()]);
        // A lazy data source looks up its own context when it starts, not when
        // this thenable object is constructed.
        function lazy(): PromiseLike<string> {
            return {
                then(onfulfilled, onrejected) {
                    item.lazy++;
                    record('lazy');
                    return Promise.resolve('recovery:' + scope()).then(onfulfilled, onrejected);
                }
            };
        }
        const recover = () => {
            item.recovery++;
            record('recovery');
            return lazy();
        };
        const captured = item.owner;
        const onError: (error: unknown) => Child =
            item.mode === 'bound-lazy' ? AsyncLocalStorage.bind(recover)
                : item.mode === 'bound-await' ? AsyncLocalStorage.bind(async () => await recover())
                : item.mode === 'explicit' ? () => {
                    item.recovery++;
                    record('recovery');
                    return <strong>{'recovery:' + scope(captured)}</strong>;
                } : recover;
        async function Eager() {
            record('eager-start');
            await item.ready.promise;
            record('eager-resume');
            return <p>{'eager:' + scope()}</p>;
        }
        function Page() {
            record('root');
            return renderDocument({
                lang: captured.locale,
                head: <title>{captured.requestId}</title>,
                body: <main>
                    <h1>{'owner:' + scope(captured)}</h1>
                    <section><Suspense fallback={<p>Loading eager</p>}><Eager /></Suspense></section>
                    <section><Suspense fallback={<p>Loading recovery</p>} onError={onError}>
                        {item.failed.promise.then(() => h('p', null, 'unexpected success'))}
                    </Suspense></section>
                </main>
            });
        }
        const output = htmlResponse(Page, {
            signal: item.controller.signal, progressive: item.progressive,
            nonce: item.nonce,
            headers: {
                'cache-control': 'no-store',
                'content-security-policy': item.progressive
                    ? `default-src 'none'; script-src 'nonce-${item.nonce}'; style-src 'unsafe-inline'`
                    : "default-src 'none'; script-src 'none'"
            }
        });
        item.started.resolve();
        return output;
    });
}

const cases = new Map<string, Scenario>();
const failures: unknown[] = [];
const server = createServer(async (req, res) => {
    const item = cases.get(req.url ?? '');
    if (!item) { res.writeHead(404).end(); return; }
    const output = response(item); // the request handler's ALS scope has exited
    const reader = output.body!.getReader();
    const close = () => {
        if (!res.writableFinished) {
            item.controller.abort(new Error('Client disconnected'));
            reader.cancel().catch(() => {});
            item.take.resolve();
        }
    };
    res.once('close', close);
    try {
        // Deliberately consume under the other synthetic scope. This models a
        // transport/queue that does not retain the handler's ambient context.
        const read = () => storage.run(item.transport, () => reader.read());
        let part = await read();
        if (res.destroyed) return;
        res.writeHead(output.status, Object.fromEntries(output.headers));
        while (!part.done && !res.destroyed) {
            item.writes++;
            res.write(part.value); // tiny bounded fixture chunks
            if (item.progressive && item.writes === 1) await item.take.promise;
            if (res.destroyed) break;
            part = await read();
        }
        if (!res.destroyed) res.end();
    } catch (error) {
        if (!item.controller.signal.aborted) failures.push(error);
        res.destroy();
    } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
        item.stopped.resolve();
    }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = server.address();
assert(address && typeof address !== 'string');
const origin = 'http://127.0.0.1:' + address.port;
async function within(promise: Promise<unknown>, label: string) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        await Promise.race([promise, new Promise((_, reject) => {
            timer = setTimeout(() => reject(Error('Timed out: ' + label)), 5000);
        })]);
    } finally { clearTimeout(timer); }
}
async function shell(path: string, item: Scenario, signal = AbortSignal.timeout(8000)) {
    const result = await fetch(origin + path, { signal });
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('content-security-policy'),
        `default-src 'none'; script-src 'nonce-${item.nonce}'; style-src 'unsafe-inline'`);
    const reader = result.body!.getReader(), decoder = new TextDecoder();
    let markup = '';
    while (!markup.includes('</script>')) {
        const part = await reader.read();
        assert(!part.done);
        markup += decoder.decode(part.value, { stream: true });
    }
    assert(markup.includes('owner:' + scope(item.owner)));
    assert(!markup.includes('owner:' + scope(item.transport)));
    assert(markup.includes('Loading eager') && markup.includes('Loading recovery'));
    assert.equal(item.writes, 1);
    return { reader, markup, decoder };
}
async function finish(reader: ReadableStreamDefaultReader<Uint8Array>, decoder = new TextDecoder()) {
    let text = '';
    for (;;) {
        const part = await reader.read();
        if (part.done) return text + decoder.decode();
        text += decoder.decode(part.value, { stream: true });
    }
}
function assertContext(item: Scenario, document: string, expected: Context, callback: Context, lazy: Context | undefined) {
    assert(document.includes('owner:' + scope(item.owner)));
    assert(document.includes('eager:' + scope(item.owner)));
    assert(document.includes('recovery:' + scope(expected)));
    assert.deepEqual(item.events.filter(([event]) => event.startsWith('eager') || event === 'root').map(([, value]) => value),
        Array(3).fill(scope(item.owner)));
    assert.deepEqual(item.events.filter(([event]) => event === 'recovery'), [['recovery', scope(callback)]]);
    assert.deepEqual(item.events.filter(([event]) => event === 'lazy'), lazy ? [['lazy', scope(lazy)]] : []);
    assert.equal(item.recovery, 1);
    assert.equal(item.lazy, lazy ? 1 : 0);
    if (item.progressive) assert.deepEqual([...document.matchAll(/<script nonce="([^"]+)">/g)].map(m => m[1]),
        Array(3).fill(item.nonce));
    else assert.doesNotMatch(document, /<script|data-lume-/);
}

try {
    // Both actual HTTP responses start before either data gate is released.
    // Each transport deliberately runs in the other fixture's scope.
    for (const mode of ['ambient', 'bound-lazy', 'bound-await', 'explicit'] as const) {
        const a = scenario(first, second, mode), b = scenario(second, first, mode);
        cases.set('/a', a); cases.set('/b', b);
        const [one, two] = await Promise.all([shell('/a', a), shell('/b', b)]);
        assert.notEqual(a.nonce, b.nonce);
        // Settle while transport demand is paused, in reverse request order.
        for (const item of [b, a]) {
            storage.run(item.transport, () => { item.ready.resolve(); item.failed.reject(Error('fixture failure')); });
        }
        await turn(); await turn();
        assert.equal(a.recovery + b.recovery, 0);
        for (const [item, client] of [[b, two], [a, one]] as const) {
            item.take.resolve();
            const document = client.markup + await finish(client.reader, client.decoder);
            const expected = mode === 'ambient' || mode === 'bound-lazy' ? item.transport : item.owner;
            const callback = mode === 'ambient' || mode === 'explicit' ? item.transport : item.owner;
            const lazy = mode === 'explicit' ? undefined : expected;
            assertContext(item, document, expected, callback, lazy);
            if (mode === 'explicit' || mode === 'bound-await') assert(!document.includes(scope(item.transport)));
            await within(item.stopped.promise, 'transport stop');
            assert.equal(item.writes, 3);
        }
        console.log(mode, 'two interleaved requests, recovery context:', mode === 'ambient' || mode === 'bound-lazy' ? 'transport (negative control)' : 'owner');
    }

    // A plain Fetch Response body consumed outside every scope is another
    // possible transport, rather than one deliberately using a different one.
    const unscoped = scenario(first, second, 'ambient');
    const unscopedReader = response(unscoped).body!.getReader();
    const unscopedShell = await unscopedReader.read();
    assert(!unscopedShell.done);
    unscoped.ready.resolve(); unscoped.failed.reject(Error('fixture failure'));
    await turn(); await turn();
    const unscopedBody = new TextDecoder().decode(unscopedShell.value) + await finish(unscopedReader);
    assert(unscopedBody.includes('eager:' + scope(first)));
    assert(unscopedBody.includes('recovery:no-scope'));
    assert.deepEqual(unscoped.events.filter(([event]) => event === 'recovery' || event === 'lazy'),
        [['recovery', 'no-scope'], ['lazy', 'no-scope']]);
    console.log('returned Response consumed without ALS context: missing recovery context (negative control)');

    // Unregistered buffered recovery is attached eagerly in the handler scope.
    const buffered = scenario(first, second, 'ambient', false);
    cases.set('/buffered', buffered);
    const pending = fetch(origin + '/buffered', { signal: AbortSignal.timeout(8000) });
    await within(buffered.started.promise, 'buffered start');
    buffered.ready.resolve(); buffered.failed.reject(Error('fixture failure'));
    const bufferedResponse = await pending;
    assert.equal(bufferedResponse.status, 200);
    assertContext(buffered, await bufferedResponse.text(), first, first, first);
    console.log('buffered recovery stayed in original request scope');

    // Cancel while the failed replacement is ready but demand is paused.
    const cancelled = scenario(first, second, 'bound-await');
    cases.set('/cancel', cancelled);
    const abort = new AbortController();
    const client = await shell('/cancel', cancelled, abort.signal);
    cancelled.failed.reject(Error('discarded failure'));
    await turn(); await turn();
    abort.abort();
    await assert.rejects(finish(client.reader, client.decoder));
    await within(cancelled.stopped.promise, 'cancelled response stopped');
    cancelled.ready.resolve();
    await turn();
    assert(cancelled.controller.signal.aborted);
    assert.equal(cancelled.recovery, 0);
    assert.equal(cancelled.lazy, 0);
    assert.equal(cancelled.writes, 1);
    assert.deepEqual(failures, []);
    console.log('cancelled ready recovery never invoked');

    // Native framework control. We do not rely on its ambient-scope behavior:
    // use explicit captured values or bind + await even when Fastify owns reads.
    const app = Fastify();
    const nativeCases = new Map<string, Scenario>();
    app.get('/:id', (request, reply) => {
        const item = nativeCases.get(request.url)!;
        reply.raw.once('close', () => {
            if (!reply.raw.writableFinished) item.controller.abort(new Error('Client disconnected'));
        });
        return reply.send(response(item)); // native send outside storage.run
    });
    const fastifyOrigin = await app.listen({ host: '127.0.0.1', port: 0 });
    try {
        const a = scenario(first, second, 'explicit'), b = scenario(second, first, 'bound-await');
        nativeCases.set('/a', a); nativeCases.set('/b', b);
        const [one, two] = await Promise.all([fetch(fastifyOrigin + '/a', { signal: AbortSignal.timeout(8000) }),
            fetch(fastifyOrigin + '/b', { signal: AbortSignal.timeout(8000) })]);
        assert.equal(one.status, 200); assert.equal(two.status, 200);
        for (const item of [b, a]) {
            item.ready.resolve(); item.failed.reject(Error('fixture failure'));
        }
        for (const [item, output] of [[b, two], [a, one]] as const) {
            const document = await output.text();
            assert(document.includes('owner:' + scope(item.owner)));
            assert(document.includes('eager:' + scope(item.owner)));
            assert(document.includes('recovery:' + scope(item.owner)));
            assert(!document.includes(scope(item.transport)));
            assert.deepEqual([...document.matchAll(/<script nonce="([^"]+)">/g)].map(m => m[1]), Array(3).fill(item.nonce));
            assert.equal(item.recovery, 1);
            if (item.mode === 'bound-await') assert.deepEqual(item.events.filter(([event]) => event === 'lazy'), [['lazy', scope(item.owner)]]);
        }
        console.log('Fastify native Response: both robust request-scope modes passed concurrent real HTTP');
    } finally {
        app.server.closeAllConnections();
        await app.close();
    }
} finally {
    for (const item of cases.values()) {
        item.take.resolve(); item.ready.resolve(); item.failed.reject(Error('cleanup'));
    }
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    storage.disable();
}
