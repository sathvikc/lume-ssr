import { test } from 'node:test';
import assert from 'node:assert/strict';
import { h, htmlResponse, renderToString, renderToStream, Suspense, use } from '../src/index.js';

async function collect(stream) {
    const decoder = new TextDecoder();
    const chunks = [];
    for await (const chunk of stream) {
        chunks.push(decoder.decode(chunk, { stream: true }));
    }
    return chunks;
}

const delay = (ms, value) => new Promise(resolve => setTimeout(() => resolve(value), ms));

test('renderToStream streams a sync tree as a single chunk', async () => {
    const chunks = await collect(renderToStream(() => h('p', null, 'hi')));
    assert.deepEqual(chunks, ['<p>hi</p>']);
});

test('renderToStream flushes the shell before suspended content', async () => {
    const Late = async () => {
        await delay(10);
        return h('span', null, 'late');
    };
    const Page = () => h('main', null,
        h('h1', null, 'Now'),
        h(Suspense, { fallback: h('p', null, 'Loading...') }, h(Late, null))
    );

    const chunks = await collect(renderToStream(Page));
    assert.equal(chunks.length, 2);
    // Shell: static content + fallback inside a boundary, plus the swap helper
    assert.ok(chunks[0].includes('<h1>Now</h1>'));
    assert.ok(chunks[0].includes('data-lume-boundary="0"'));
    assert.ok(chunks[0].includes('<p>Loading...</p>'));
    assert.ok(chunks[0].includes('window.$lume'));
    assert.ok(!chunks[0].includes('<span>late</span>'));
    // Chunk: resolved content in a template plus the swap call
    assert.ok(chunks[1].includes('<template data-lume-chunk="0"><span>late</span></template>'));
    assert.ok(chunks[1].includes('$lume(0)'));
});

test('multiple Suspense boundaries stream independently', async () => {
    const Fast = async () => delay(5, h('i', null, 'fast'));
    const Slow = async () => delay(30, h('b', null, 'slow'));
    const Page = () => h('div', null,
        h(Suspense, { fallback: 'f1' }, h(Slow, null)),
        h(Suspense, { fallback: 'f2' }, h(Fast, null))
    );

    const chunks = await collect(renderToStream(Page));
    assert.equal(chunks.length, 3);
    // The fast boundary arrives before the slow one (out-of-order)
    assert.ok(chunks[1].includes('fast'));
    assert.ok(chunks[2].includes('slow'));
});

test('Suspense with sync children renders inline (no boundary)', async () => {
    const Page = () => h('div', null, h(Suspense, { fallback: 'x' }, h('p', null, 'sync')));
    const chunks = await collect(renderToStream(Page));
    assert.deepEqual(chunks, ['<div><p>sync</p></div>']);
});

test('Suspense is transparent inside renderToString', async () => {
    const Late = async () => h('span', null, 'late');
    const out = await renderToString(h('div', null, h(Suspense, { fallback: 'x' }, h(Late, null))));
    assert.equal(out, '<div><span>late</span></div>');
});

test('failed boundary keeps its fallback when no onError is given', async () => {
    const Boom = async () => { throw new Error('boom'); };
    const original = console.error;
    console.error = () => {};
    try {
        const Page = () => h('div', null, h(Suspense, { fallback: h('p', null, 'spinner') }, h(Boom, null)));
        const chunks = await collect(renderToStream(Page));
        assert.equal(chunks.length, 1);
        assert.ok(chunks[0].includes('spinner'));
    } finally {
        console.error = original;
    }
});

test('failed boundary renders onError markup', async () => {
    const Boom = async () => { throw new Error('boom'); };
    const Page = () => h('div', null,
        h(Suspense, {
            fallback: 'loading',
            onError: (err) => h('p', { class: 'error' }, err.message)
        }, h(Boom, null))
    );
    const chunks = await collect(renderToStream(Page));
    assert.equal(chunks.length, 2);
    assert.ok(chunks[1].includes('<p class="error">boom</p>'));
});

test('onError works in renderToString mode too', async () => {
    const Boom = async () => { throw new Error('boom'); };
    const out = await renderToString(
        h(Suspense, { onError: () => h('p', null, 'failed') }, h(Boom, null))
    );
    assert.equal(out, '<p>failed</p>');
});

test('async fallback throws a clear error', () => {
    const Late = async () => 'x';
    assert.throws(
        () => renderToStream(() => h(Suspense, { fallback: h(Late, null) }, h(Late, null))),
        /fallback must be synchronous/
    );
});

test('escaping still applies to streamed content', async () => {
    const Evil = async () => '<script>alert(1)</script>';
    const Page = () => h(Suspense, { fallback: 'x' }, h(Evil, null));
    const chunks = await collect(renderToStream(Page));
    assert.ok(chunks[1].includes('&lt;script&gt;'));
    assert.ok(!chunks[1].includes('<script>alert(1)'));
});

test('Suspense error replacements use child escaping in both modes', async () => {
    const page = () => h(Suspense, {
        onError: async () => ['<note>', Promise.resolve(h('b', null, 'retry'))]
    }, Promise.reject(new Error('unavailable')));
    const expected = '&lt;note&gt;<b>retry</b>';
    assert.equal(await renderToString(page), expected);
    const chunks = await collect(renderToStream(page));
    assert.ok(chunks[1].includes(`>${expected}</template>`));
});

test('a rejected nested boundary is observed while the shell is pending', async () => {
    let finish;
    const shell = new Promise(resolve => { finish = resolve; });
    const stream = renderToStream(() => h('main', null, shell,
        h(Suspense, { fallback: 'pending', onError: err => err.message },
            Promise.resolve([Promise.reject(new Error('<offline>'))]))
    ));
    await new Promise(resolve => setImmediate(resolve));
    finish('ready');
    const chunks = await collect(stream);
    assert.match(chunks[0], /ready.*pending/);
    assert.match(chunks[1], /&lt;offline&gt;/);
});

test('invalid asynchronous fallbacks do not orphan rejected work', async () => {
    assert.throws(() => renderToStream(() => h(Suspense, {
        fallback: Promise.reject(new Error('bad fallback'))
    }, Promise.reject(new Error('bad content')))), /fallback must be synchronous/);
    await new Promise(resolve => setImmediate(resolve));
});

test('unused fallback rejections cannot escape sync streams or buffered rendering', async () => {
    const ignored = () => [Promise.resolve([Promise.reject(new Error('unused'))])];
    const chunks = await collect(renderToStream(() => h(Suspense, { fallback: ignored() }, 'ok')));
    assert.deepEqual(chunks, ['ok']);
    const buffered = h(Suspense, { fallback: ignored() }, Promise.resolve('ok'));
    assert.equal(await renderToString(buffered), 'ok');
    await new Promise(resolve => setImmediate(resolve));
});

function deferred() {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}

const turn = () => new Promise(resolve => setImmediate(resolve));
const readText = async reader => new TextDecoder().decode((await reader.read()).value);

// A cancelled reader hides attempts to write to a closed controller.
// Count calls *before* the Web Streams implementation accepts or rejects them.
async function observeStream(run) {
    const events = { writes: 0, logs: [], unhandled: [] };
    const proto = ReadableStreamDefaultController.prototype;
    const enqueue = proto.enqueue;
    const log = console.error;
    const unhandled = error => events.unhandled.push(error);
    proto.enqueue = function (chunk) {
        events.writes++;
        return enqueue.call(this, chunk);
    };
    console.error = (...args) => events.logs.push(args);
    process.on('unhandledRejection', unhandled);
    try {
        await run(events);
        await turn();
        assert.deepEqual(events.unhandled, []);
        assert.deepEqual(events.logs, []);
    } finally {
        proto.enqueue = enqueue;
        console.error = log;
        process.off('unhandledRejection', unhandled);
    }
}

test('cancel before shell drops output and observes rejection', () => observeStream(async events => {
    const shell = deferred(), late = deferred();
    const reader = renderToStream(() => [shell.promise, h(Suspense, {}, late.promise)]).getReader();
    const read = reader.read();
    await reader.cancel('disconnect');
    assert.ok((await read).done);
    late.reject(new Error('unused'));
    shell.resolve('never sent');
    await turn();
    assert.equal(events.writes, 0);
}));

test('Response body cancellation after shell abandons pending successes and failures', () =>
    observeStream(async events => {
        const ok = deferred(), bad = deferred(), handled = deferred();
        let calls = 0;
        const reader = htmlResponse(() => [
            h(Suspense, {}, ok.promise),
            h(Suspense, {}, bad.promise),
            h(Suspense, { onError: () => ++calls }, handled.promise)
        ]).body.getReader();
        assert.match(await readText(reader), /window\.\$lume/);
        await reader.cancel();
        ok.resolve('late');
        bad.reject(new Error('late'));
        handled.reject(new Error('late'));
        await turn();
        assert.equal(calls, 0);
        assert.equal(events.writes, 1);
    }));

test('cancel with a pending read inside async error recovery', () => observeStream(async events => {
    const started = deferred(), replacement = deferred(), late = deferred();
    const reader = renderToStream(() => [
        h(Suspense, { onError() { started.resolve(); return replacement.promise; } }, Promise.reject('bad')),
        h(Suspense, {}, late.promise)
    ]).getReader();
    await reader.read();
    const read = reader.read();
    await started.promise;
    await reader.cancel();
    assert.ok((await read).done);
    replacement.resolve('<unused>');
    late.reject(new Error('late'));
    await turn();
    assert.equal(events.writes, 1);
}));

test('slow reader controls writes and recovery, even when all results are ready', () =>
    observeStream(async events => {
        let calls = 0;
        const count = 64;
        const reader = renderToStream(() => Array.from({ length: count }, (_, i) =>
            h(Suspense, { onError: () => { calls++; return 'x'.repeat(8192); } }, Promise.reject(i))
        )).getReader();
        await turn();
        assert.equal(events.writes, 0);
        await reader.read();
        await turn();
        assert.equal(calls, 0);
        for (let i = 1; i <= count; i++) {
            assert.equal((await reader.read()).done, false);
            await turn();
            assert.equal(events.writes, i + 1);
            assert.equal(calls, i);
        }
        await reader.closed;
    }));

test('interleaved streams, nested responses and buffered functions isolate registrations', async () => {
    const unregister = use({
        name: 'request-label',
        element(tag, props) {
            if (tag === 'b') return { props: { title: props.label } };
        }
    });
    const a = deferred(), b = deferred(), nested = deferred();
    const errors = [];
    let inner;
    const Page = ({ label, task }) => {
        if (label === 'A') {
            inner = htmlResponse(Page, { props: { label: 'N', task: nested } }).body.getReader();
            assert.throws(() => renderToStream(() => { throw new Error('inner'); }), /inner/);
        }
        const buffered = renderToString(() => h(Suspense, {}, Promise.resolve(label + '-buffered')));
        return [buffered, h(Suspense, {
            fallback: label + '-wait',
            onError(err) {
                errors.push([label, err]);
                return h('b', { label }, err);
            }
        }, task.promise)];
    };
    try {
        const first = renderToStream(Page, { label: 'A', task: a }).getReader();
        const second = renderToStream(Page, { label: 'B', task: b }).getReader();
        for (const [reader, label] of [[second, 'B'], [inner, 'N'], [first, 'A']]) {
            const shell = await readText(reader);
            assert.ok(shell.startsWith(label + '-buffered<div data-lume-boundary="0"'));
            assert.ok(shell.includes('>' + label + '-wait</div>'));
            assert.doesNotMatch(shell, /data-lume-boundary="1"/);
        }
        for (const [reader, task, label] of [[inner, nested, 'N'], [second, b, 'B'], [first, a, 'A']]) {
            task.reject('<' + label + '>');
            assert.equal(await readText(reader),
                `<template data-lume-chunk="0"><b title="${label}">&lt;${label}&gt;</b></template><script>$lume(0)</script>`);
            assert.ok((await reader.read()).done);
        }
        assert.deepEqual(errors, [['N', '<N>'], ['B', '<B>'], ['A', '<A>']]);
    } finally {
        unregister();
    }
});

test('failed parent never streams unreachable children or waits for them', () => observeStream(async events => {
    const slow = deferred();
    const reader = renderToStream(() => h(Suspense, {
        fallback: 'loading', onError: () => 'failed'
    }, h(Suspense, {}, Promise.resolve('unused')), h(Suspense, {}, slow.promise),
    Promise.reject('parent'))).getReader();
    await reader.read();
    const next = await readText(reader);
    let closed = false;
    reader.closed.then(() => { closed = true; });
    await turn();
    slow.reject('late');
    await turn();
    assert.match(next, />failed<\/template>/);
    assert.ok(closed);
    assert.equal(events.writes, 2);
}));
