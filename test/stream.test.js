import { getEventListeners } from 'node:events';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { h, htmlResponse, renderToString, renderToStream, renderSequence, raw, Suspense, use } from '../src/index.js';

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

test('AbortSignal skips a pre-aborted component and preserves the reason on body reads', () =>
    observeStream(async events => {
        const reason = new Error('gone');
        const signal = AbortSignal.abort(reason);
        const response = htmlResponse(() => assert.fail('component started'), { signal });
        await assert.rejects(response.text(), error => error === reason);
        await assert.rejects(renderToStream(Promise.reject('unused'), {}, { signal }).getReader().read(),
            error => error === reason);
        assert.equal(events.writes, 0);
    }));

test('aborting a pending shell or boundary errors reads and releases the signal', () =>
    observeStream(async events => {
        for (const shell of [true, false]) {
            const abort = new AbortController();
            const task = deferred();
            const reader = htmlResponse(() => shell ? task.promise : h(Suspense, {}, task.promise),
                { signal: abort.signal }).body.getReader();
            if (!shell) await reader.read();
            const read = reader.read();
            const reason = { shell };
            abort.abort(reason);
            await assert.rejects(read, error => error === reason);
            await assert.rejects(reader.closed, error => error === reason);
            task.reject('abandoned');
            await turn();
        }
        assert.equal(events.writes, 1);
    }));

test('synchronous abort during evaluation or recovery wins over late work', () =>
    observeStream(async events => {
        const abort = new AbortController();
        const { signal } = abort;
        const response = htmlResponse(() => {
            abort.abort('stopped');
            return Promise.reject('abandoned');
        }, { signal });
        await assert.rejects(response.text(), reason => reason === 'stopped');

        const other = new AbortController();
        const reader = renderToStream(() => h(Suspense, {
            onError() {
                other.abort(null);
                return Promise.reject('unused');
            }
        }, Promise.reject('bad')), {}, { signal: other.signal }).getReader();
        await reader.read();
        await assert.rejects(reader.read(), reason => reason === null);
        assert.equal(events.writes, 1);
    }));

test('terminal paths detach listeners, including response construction failure', async () => {
    const { signal } = new AbortController();
    const listeners = () => getEventListeners(signal, 'abort').length;
    const stream = renderToStream('ok', {}, { signal });
    assert.equal(listeners(), 1);
    await stream.cancel();
    assert.equal(listeners(), 0);
    assert.equal(await htmlResponse('ok', { signal }).text(), 'ok');
    assert.equal(listeners(), 0);
    await assert.rejects(htmlResponse(() => Promise.reject(new Error('root')), { signal }).text(), /root/);
    assert.equal(listeners(), 0);
    assert.throws(() => htmlResponse('unused', { status: 204, signal }), TypeError);
    assert.equal(listeners(), 0);
});

test('htmlResponse validates metadata before evaluating a component', async () => {
    let started = 0;
    const component = () => { started++; return h('p', null, 'A & B'); };
    for (const init of [{ status: 204 }, { status: 205 }, { status: 304 },
        { status: 99 }, { status: 101 }, { status: 600 }, { statusText: 'bad\n' },
        { statusText: 'bad\r' }, { statusText: 'bad\0' }, { statusText: 'bad\x7f' },
        { statusText: '\u2603' }, { headers: { 'bad name': 'x' } }]) {
        assert.throws(() => htmlResponse(component, init));
        assert.equal(started, 0);
    }
    let conversions = 0, textConversions = 0;
    const response = htmlResponse(component, {
        status: { valueOf() { conversions++; return 201; } },
        statusText: { toString() { textConversions++; return 'Cr\xe9ated\t'; } },
        headers: { 'content-type': 'text/custom', 'x-adopter': 'yes' }
    });
    assert.equal(conversions, 1);
    assert.equal(textConversions, 1);
    assert.equal(response.status, 201);
    assert.equal(response.statusText, 'Cr\xe9ated\t');
    assert.equal(response.headers.get('content-type'), 'text/custom');
    assert.equal(response.headers.get('x-adopter'), 'yes');
    assert.equal(await response.text(), '<p>A &amp; B</p>');
    assert.equal(started, 1);
    const unused = Promise.reject(new Error('already started'));
    assert.throws(() => htmlResponse([unused], { status: 304 }), TypeError);
    await new Promise(resolve => setImmediate(resolve));
});

test('root and recovery failures abandon sibling work and error the body', () =>
    observeStream(async events => {
        for (const mode of ['root', 'throw', 'reject']) {
            const failure = new Error(mode);
            const abandoned = deferred();
            const reader = renderToStream(() => [
                h(Suspense, {}, abandoned.promise),
                mode === 'root' ? Promise.reject(failure) : h(Suspense, {
                    onError() {
                        if (mode === 'throw') throw failure;
                        return Promise.reject(failure);
                    }
                }, Promise.reject('bad'))
            ]).getReader();
            if (mode !== 'root') await reader.read();
            await assert.rejects(reader.read(), error => error === failure);
            abandoned.reject('abandoned');
            await turn();
        }
        assert.equal(events.writes, 2);
    }));

test('independent siblings can satisfy concurrent reads during pending recovery', async () => {
    const replacement = deferred(), started = deferred(), sibling = deferred();
    const reader = renderToStream(() => [
        h(Suspense, { onError() { started.resolve(); return replacement.promise; } }, Promise.reject('bad')),
        h(Suspense, {}, sibling.promise)
    ]).getReader();
    const reads = [readText(reader), readText(reader), readText(reader), reader.read()];
    await started.promise;
    sibling.resolve('independent');
    assert.match(await reads[0], /window\.\$lume/);
    assert.match(await reads[1], /independent/);
    replacement.resolve('recovered');
    assert.match(await reads[2], /recovered/);
    assert.ok((await reads[3]).done);
});

test('replacing a live fallback retires its pending descendants', () => observeStream(async events => {
    const nested = deferred(), parent = deferred();
    const reader = renderToStream(() => h(Suspense, {
        fallback: h(Suspense, { fallback: 'wait' },
            h(Suspense, {}, nested.promise), Promise.resolve('ready'))
    }, parent.promise)).getReader();
    assert.match(await readText(reader), /wait/);
    assert.match(await readText(reader), /ready/);
    parent.resolve('done');
    assert.match(await readText(reader), />done</);
    await reader.closed;
    nested.reject('unused');
    assert.equal(events.writes, 3);
}));

test('discarded boundaries do not add scripts or keep a sync page open', () => observeStream(async () => {
    const discarded = deferred();
    const chunks = await collect(renderToStream(() => {
        h(Suspense, {}, discarded.promise);
        return h('p', {}, 'ok');
    }));
    discarded.reject('unused');
    assert.deepEqual(chunks, ['<p>ok</p>']);
}));

test('reading A synchronously inside B cannot register A recovery on B', async () => {
    const a = renderToStream(() => h(Suspense, {
        onError: () => h(Suspense, { fallback: 'A wait' }, Promise.resolve('A done'))
    }, Promise.reject('A'))).getReader();
    await a.read();
    await turn();
    let recovery;
    const b = renderToStream(() => {
        recovery = readText(a);
        return h(Suspense, { fallback: 'B wait' }, Promise.resolve('B done'));
    }).getReader();
    assert.match(await recovery, />A done<\/template>/);
    assert.ok((await a.read()).done);
    assert.match(await readText(b), /data-lume-boundary="0".*>B wait<\/div>/);
    assert.match(await readText(b), />B done<\/template>/);
    assert.ok((await b.read()).done);
});

test('retiring nested fallbacks leaves adjacent markers live', () => observeStream(async () => {
    const abandoned = deferred(), adjacent = deferred();
    const reader = renderToStream(() => {
        let fallback = 'wait';
        for (let i = 0; i < 800; i++) fallback = h(Suspense, { fallback }, abandoned.promise);
        return [
            h(Suspense, { fallback: ['🪴', fallback] }, Promise.resolve('replaced')),
            h(Suspense, { fallback: 'adjacent' }, adjacent.promise)
        ];
    }).getReader();
    assert.match(await readText(reader), /adjacent/);
    assert.match(await readText(reader), /replaced/);
    abandoned.reject('unused');
    adjacent.resolve('still live');
    assert.match(await readText(reader), /still live/);
    await reader.closed;
}));

test('buffered stream and htmlResponse resolve all Suspense without swap scripts', async () => {
    const page = ({ item }) => h('table', null, h('tbody', null,
        h(Suspense, { fallback: 'waiting' },
            h('tr', null, h('td', null, item)))));
    const expected = '<table><tbody><tr><td>A&amp;B</td></tr></tbody></table>';
    const value = deferred();
    const reader = renderToStream(page, { item: value.promise }, { progressive: false }).getReader();
    let settled = false;
    const read = readText(reader).then(result => { settled = true; return result; });
    await turn();
    assert.equal(settled, false);
    value.resolve('A&B');
    assert.equal(await read, expected);
    assert.ok((await reader.read()).done);
    const response = htmlResponse(page, {
        props: { item: Promise.resolve('A&B') },
        progressive: false, nonce: 'unused', status: 201,
        headers: { 'content-security-policy': "script-src 'none'" }
    });
    assert.equal(response.status, 201);
    assert.equal(response.headers.get('content-security-policy'), "script-src 'none'");
    assert.equal(await response.text(), expected);
});

test('buffered boundaries propagate failure or render escaped recovery instead of fallbacks', async () => {
    const page = () => h(Suspense, { fallback: 'hidden' }, Promise.reject(new Error('offline')));
    await assert.rejects(collect(renderToStream(page, {}, { progressive: false })), /offline/);
    const recovered = () => h(Suspense, {
        fallback: 'hidden', onError: () => h('p', null, '<retry>')
    }, Promise.reject('offline'));
    assert.deepEqual(await collect(renderToStream(recovered, {}, { progressive: false })),
        ['<p>&lt;retry&gt;</p>']);
});

test('buffered option retains cancellation and rejection handling', () => observeStream(async events => {
    const late = deferred();
    const signal = new AbortController();
    const reader = renderToStream(() => h(Suspense, { fallback: 'wait' }, late.promise),
        {}, { progressive: false, signal: signal.signal }).getReader();
    const read = reader.read();
    await reader.cancel('disconnect');
    assert.ok((await read).done);
    assert.equal(getEventListeners(signal.signal, 'abort').length, 0);
    late.reject('unused work');
    await turn();
    assert.equal(events.writes, 0);

    const failed = deferred();
    const controller = new AbortController();
    const second = renderToStream(() => h(Suspense, {}, failed.promise),
        {}, { progressive: false, signal: controller.signal }).getReader();
    const pending = second.read();
    controller.abort('aborted');
    await assert.rejects(pending, reason => reason === 'aborted');
    failed.reject('unused');
    await turn();
    assert.equal(events.writes, 0);
}));

test('stream options validate before evaluating application code', () => observeStream(async () => {
    const page = () => { throw new Error('must not run'); };
    assert.throws(() => renderToStream(page, {}, { progressive: 'false' }), /must be a boolean/);
    assert.throws(() => renderToStream(page, {}, { nonce: 123 }), /nonce must be a string/);
    assert.throws(() => renderToStream(Promise.reject('unused'), {}, { nonce: 123 }), /nonce must be a string/);
}));

test('nonces are encoded on every swap script and isolated to each concurrent response', async () => {
    const a = deferred(), b = deferred();
    const component = ({ late }) => h(Suspense, { fallback: 'wait' }, late);
    const first = htmlResponse(component, { props: { late: a.promise }, nonce: 'first' }).body.getReader();
    const second = renderToStream(component, { late: b.promise }, { nonce: 'second" & inert' }).getReader();
    assert.match(await readText(first), /<script nonce="first">window/);
    assert.match(await readText(second), /<script nonce="second&quot; &amp; inert">window/);
    b.resolve('B');
    a.resolve('A');
    assert.match(await readText(second), /<script nonce="second&quot; &amp; inert">\$lume/);
    assert.match(await readText(first), /<script nonce="first">\$lume/);
    assert.ok((await first.read()).done);
    assert.ok((await second.read()).done);
});

test('duplicating the same emitted boundary rejects before writing the shell', () => observeStream(async events => {
    const pending = deferred();
    const reader = renderToStream(() => {
        const boundary = h(Suspense, { fallback: 'wait' }, pending.promise);
        return [boundary, boundary];
    }).getReader();
    await assert.rejects(reader.read(), /only once per stream/);
    pending.reject('unused');
    await turn();
    assert.equal(events.writes, 0);
}));

test('a restricted subtree can buffer independently inside an outer progressive region', async () => {
    const item = deferred();
    const reader = renderToStream(() => h('main', null,
        h('h1', null, 'Inventory'),
        h(Suspense, { fallback: 'loading rows' }, Promise.resolve(renderToString(() =>
            h('table', null, h('tbody', null, h(Suspense, { fallback: 'never emitted' },
                h('tr', null, h('td', null, item.promise))))))).then(raw))
    )).getReader();
    const shell = await readText(reader);
    assert.match(shell, /Inventory.*loading rows/);
    assert.doesNotMatch(shell, /never emitted|<tbody>/);
    item.resolve('A&B');
    assert.match(await readText(reader), /<table><tbody><tr><td>A&amp;B<\/td><\/tr><\/tbody><\/table>/);
    assert.ok((await reader.read()).done);
});

test('a duplicate emitted by a later replacement rejects before writing that chunk', () => observeStream(async events => {
    const child = deferred(), parent = deferred();
    const reader = renderToStream(() => {
        const boundary = h(Suspense, { fallback: 'child wait' }, child.promise);
        return [boundary, h(Suspense, { fallback: 'parent wait' },
            parent.promise.then(() => boundary))];
    }).getReader();
    assert.match(await readText(reader), /child wait.*parent wait/);
    parent.resolve();
    await assert.rejects(reader.read(), /only once per stream/);
    child.reject('unused');
    assert.equal(events.writes, 1);
}));

for (const nested of [false, true]) {
    for (const state of ['unread', 'cancelled', 'aborted']) {
        test(`${nested ? 'nested' : 'root'} buffered recovery stays eager when the body is ${state}`, () =>
            observeStream(async events => {
                const task = deferred(), controller = new AbortController();
                let calls = 0;
                const recover = () => h(Suspense, {
                    fallback: 'inner fallback',
                    onError() {
                        calls++;
                        return h('b', null, '<retry>');
                    }
                }, task.promise);
                const page = nested
                    ? () => h(Suspense, { fallback: 'outer fallback' },
                        Promise.resolve(renderToString(recover)).then(raw))
                    : recover;
                const reader = renderToStream(page, {}, {
                    progressive: nested, signal: controller.signal
                }).getReader();

                if (state === 'cancelled') await reader.cancel('disconnect');
                if (state === 'aborted') {
                    const closed = assert.rejects(reader.closed, reason => reason === 'disconnect');
                    controller.abort('disconnect');
                    await closed;
                }
                task.reject('offline');
                await turn();
                assert.equal(calls, 1);
                // Buffered application recovery can run even when the stream
                // hasn't been read or is gone, but cannot write after stop.
                assert.equal(events.writes, 0);
                if (state === 'unread') {
                    if (nested) assert.match(await readText(reader), /outer fallback/);
                    assert.match(await readText(reader), /<b>&lt;retry&gt;<\/b>/);
                    assert.ok((await reader.read()).done);
                } else if (state === 'cancelled') {
                    assert.ok((await reader.read()).done);
                } else {
                    await assert.rejects(reader.read(), reason => reason === 'disconnect');
                }
            }));
    }
}

test('discarding a stream root or fallback never starts lazy work', () => observeStream(async () => {
    let starts = 0;
    const lazy = { then(resolve) { starts++; resolve('unused'); } };
    const reason = new Error('cancelled');
    const skipped = { get then() { throw new Error('unused getter'); } };
    const signal = AbortSignal.abort(reason);
    const response = htmlResponse([lazy, Promise.reject(reason)], { signal });
    await assert.rejects(response.text(), err => err === reason);
    assert.throws(() => renderToStream([skipped], {}, { nonce: 1 }), /nonce must be a string/);
    assert.throws(() => renderToStream([lazy], {}, { progressive: null }), /must be a boolean/);
    assert.equal(String(h(Suspense, { fallback: skipped }, 'ok')), 'ok');
    assert.equal(await renderToString(h(Suspense, { fallback: lazy }, Promise.resolve('<ok>'))), '&lt;ok&gt;');
    await turn();
    assert.equal(starts, 0);
}));

test('an async list with a failing getter recovers inside its own boundary', async () => {
    const children = [Promise.reject(new Error('first')), , Promise.reject(new Error('late'))];
    Object.defineProperty(children, 1, { get() { throw new Error('<offline>'); } });
    const chunks = await collect(renderToStream(() => h('main', null,
        h(Suspense, { fallback: 'loading', onError: err => err.message }, Promise.resolve(children)),
        h(Suspense, { fallback: 'waiting' }, Promise.resolve('ready'))
    )));
    assert.match(chunks[0], /loading.*waiting/);
    assert.ok(chunks.some(chunk => chunk.includes('data-lume-chunk="0">&lt;offline&gt;</template>')));
    assert.ok(chunks.some(chunk => chunk.includes('data-lume-chunk="1">ready</template>')));
    await turn();
});

test('registered swaps in restricted element contents reject before emitting a shell', () => {
    const tags = ['select', 'OPTION', 'optgroup', 'textarea', 'title', 'script', 'style',
        'template', 'iframe', 'xmp', 'noembed', 'noframes', 'noscript', 'plaintext'];
    for (const tag of tags) {
        assert.throws(() => renderToStream(() => h(tag, null,
            h(Suspense, { fallback: 'Loading' }, Promise.resolve('ready')))),
        error => error instanceof TypeError && error.message.includes('<' + tag + '>'));
    }
});

test('restricted marker check rejects an async joined child without emitting bytes', async () => {
    const page = () => h('select', null, Promise.resolve(''),
        h(Suspense, { fallback: h('option', null, 'Loading') },
            Promise.resolve(h('option', null, 'ready'))));
    const reader = renderToStream(page).getReader();
    await assert.rejects(reader.read(), /Suspense.*<select>/);
});

test('restricted elements accept plain async children and resolved Suspense', async () => {
    const tags = ['select', 'option', 'optgroup', 'textarea', 'title', 'script', 'style',
        'template', 'iframe', 'xmp', 'noembed', 'noframes', 'noscript', 'plaintext'];
    for (const tag of tags) {
        const page = () => h(tag, null,
            h(Suspense, { fallback: 'discarded' }, Promise.resolve('A&B')));
        const expected = '<' + tag + '>A&amp;B</' + tag + '>';
        assert.deepEqual(await collect(renderToStream(page, {}, { progressive: false })), [expected]);
        assert.equal(await renderToString(page), expected);
        assert.deepEqual(await collect(renderToStream(() => h(tag, null, Promise.resolve('A&B')))), [expected]);
        assert.deepEqual(await collect(renderToStream(() => h(tag, null, h(Suspense, { fallback: 'ignored' }, 'A&B')))), [expected]);
    }
});

test('whole restricted element can suspend and unrelated form fields remain outside boundaries', async () => {
    const chunks = await collect(renderToStream(() => h('main', null,
        h('form', null, h('textarea', { name: 'note' }, 'Text')),
        h(Suspense, { fallback: h('p', null, 'Loading choices') },
            Promise.resolve(h('select', null, h('option', null, 'ready')))))));
    assert.equal(chunks.length, 2);
    assert.match(chunks[0], /<textarea name="note">Text<\/textarea><\/form><div data-lume-boundary="0"/);
    assert.match(chunks[1], /<template data-lume-chunk="0"><select><option>ready<\/option><\/select><\/template>/);
});

test('literal escaped marker-looking text and trusted whole-element markup retain their contracts', async () => {
    const text = '<div data-lume-boundary="0" style="display:contents">';
    const chunks = await collect(renderToStream(() => h('main', null,
        h(Suspense, { fallback: 'Waiting' }, Promise.resolve('ready')),
        h('textarea', null, text),
        h('textarea', { dangerouslySetInnerHTML: { __html: 'trusted &amp; text' } }),
        raw('<template>trusted</template>'))));
    assert.match(chunks[0], /<textarea>&lt;div data-lume-boundary=/);
    assert.match(chunks[0], /<textarea>trusted &amp; text<\/textarea><template>trusted<\/template>/);
});


test('aborting during root evaluation discards lazy results without reading skipped getters', () =>
    observeStream(async events => {
        let thenReads = 0, starts = 0, arrayReads = 0;
        const lazy = { get then() { thenReads++; return resolve => { starts++; resolve('unused'); }; } };
        const skipped = { get then() { throw new Error('unused getter'); } };
        for (const progressive of [true, false]) {
            const controller = new AbortController();
            const reason = { progressive };
            const page = () => {
                controller.abort(reason);
                const values = [lazy, skipped, Promise.reject('abandoned')];
                Object.defineProperty(values, 3, { get() { arrayReads++; return lazy; } });
                return values;
            };
            const reader = htmlResponse(page, { signal: controller.signal, progressive }).body.getReader();
            await assert.rejects(reader.read(), error => error === reason);
            await assert.rejects(reader.closed, error => error === reason);
            assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
        }
        await turn();
        assert.deepEqual({ thenReads, starts, arrayReads }, { thenReads: 0, starts: 0, arrayReads: 0 });
        assert.equal(events.writes, 0);
    }));

test('aborting after registering a boundary does not activate its recovery or lazy root work', () =>
    observeStream(async events => {
        const controller = new AbortController();
        const task = deferred();
        let recoveries = 0, starts = 0;
        const reader = renderToStream(() => {
            const boundary = h(Suspense, { onError() { recoveries++; return 'failed'; } }, task.promise);
            controller.abort('stopped');
            return [boundary, { then(resolve) { starts++; resolve('unused'); } }];
        }, {}, { signal: controller.signal }).getReader();
        await assert.rejects(reader.read(), reason => reason === 'stopped');
        task.reject('abandoned');
        await turn();
        assert.equal(recoveries, 0);
        assert.equal(starts, 0);
        assert.equal(events.writes, 0);
    }));

test('synchronous abort or reader cancellation inside registered recovery skips unused thenables', () =>
    observeStream(async events => {
        for (const terminal of ['abort', 'cancel']) {
            const controller = new AbortController();
            let reader, cancellation, thenReads = 0, starts = 0, arrayReads = 0;
            const lazy = { get then() { thenReads++; return resolve => { starts++; resolve('unused'); }; } };
            const reason = { terminal };
            reader = renderToStream(() => h(Suspense, {
                fallback: 'waiting',
                onError() {
                    if (terminal === 'abort') controller.abort(reason);
                    else cancellation = reader.cancel(reason);
                    const values = [lazy, Promise.reject('already started')];
                    Object.defineProperty(values, 2, { get() { arrayReads++; return 'unused'; } });
                    return values;
                }
            }, Promise.reject('primary error')), {}, { signal: controller.signal }).getReader();
            assert.match(await readText(reader), /waiting/);
            if (terminal === 'abort') {
                await assert.rejects(reader.read(), error => error === reason);
                await assert.rejects(reader.closed, error => error === reason);
            } else {
                assert.equal((await reader.read()).done, true);
                await cancellation;
                await reader.closed;
                assert.equal(controller.signal.aborted, false);
            }
            await turn();
            assert.deepEqual({ thenReads, starts, arrayReads }, { thenReads: 0, starts: 0, arrayReads: 0 });
            assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
        }
        assert.equal(events.writes, 2);
    }));

test('ordinary lazy root and recovery still start once; root synchronous throw keeps its contract', async () => {
    let starts = 0;
    const lazy = { then(resolve) { starts++; resolve('<value>'); } };
    assert.equal(await htmlResponse(() => lazy).text(), '<value>');
    const chunks = await collect(renderToStream(() => h(Suspense, {
        fallback: 'waiting',
        onError: () => lazy
    }, Promise.reject('failure'))));
    assert.match(chunks[1], /&lt;value&gt;/);
    assert.equal(starts, 2);
    const controller = new AbortController();
    const thrown = new Error('component failed');
    assert.throws(() => renderToStream(() => {
        controller.abort('cancelled');
        throw thrown;
    }, {}, { signal: controller.signal }), error => error === thrown);
});

test('a synchronous Suspense child failure observes unused fallback promises in both stream modes', async () => {
    const primary = Error('child inspection failed');
    let getters = 0, recoveries = 0;
    const bad = { get then() { throw primary; } };
    const lazy = { get then() { getters++; throw Error('unused lazy fallback'); } };
    function fallback() {
        const values = [Promise.resolve([Promise.reject(Error('unused nested fallback'))]), lazy];
        Object.defineProperty(values, 2, { get() { getters++; throw Error('unused array getter'); } });
        return values;
    }
    const page = () => h(Suspense, { fallback: fallback(), onError() { recoveries++; } }, bad);
    assert.throws(page, error => error === primary);
    assert.throws(() => renderToString(page), error => error === primary);
    for (const progressive of [true, false]) {
        assert.throws(() => htmlResponse(page, { progressive }), error => error === primary);
    }
    // The direct built-in also accepts arrays without h's flattening step.
    const children = ['prefix', , Promise.reject(Error('unused child'))];
    Object.defineProperty(children, 1, { get() { throw primary; } });
    assert.throws(() => Suspense({ children, fallback: fallback(), onError() { recoveries++; } }),
        error => error === primary);
    await turn();
    assert.deepEqual({ getters, recoveries }, { getters: 0, recoveries: 0 });
});

test('ordered Suspense child failure preserves the read error and releases its cursor once', async () => {
    const primary = Error('row failed'), fallback = deferred();
    const abort = new AbortController();
    let returns = 0, signal, recoveries = 0;
    const reader = renderSequence(work => {
        signal = work;
        return {
            async next() { return { done: false, value: 'row' }; },
            async return() { returns++; return { done: true }; }
        };
    }, {
        signal: abort.signal,
        render() {
            return h(Suspense, { fallback: Promise.resolve([fallback.promise]), onError() { recoveries++; } },
                { get then() { throw primary; } });
        },
        after() { assert.fail('failed sequence completion'); }
    }).getReader();
    await assert.rejects(reader.read(), error => error === primary);
    await assert.rejects(reader.closed, error => error === primary);
    fallback.reject(Error('discarded fallback rejected late'));
    await turn();
    assert.equal(signal.reason, primary);
    assert.equal(returns, 1);
    assert.equal(recoveries, 0);
    assert.equal(getEventListeners(abort.signal, 'abort').length, 0);
});
