import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { h, raw, renderSequence, renderToStream, Suspense } from '../src/index.js';

const decode = bytes => new TextDecoder().decode(bytes);
const later = () => new Promise(resolve => setImmediate(resolve));
function gate() {
    let resolve, reject;
    const promise = new Promise((a,b) => { resolve = a; reject = b; });
    return { promise, resolve, reject };
}

test('sequence opens on demand, escapes children and emits exactly one ordered chunk per pull', async () => {
    const external = new AbortController();
    let opens = 0, nexts = 0, returns = 0, signal;
    const values = [raw('<main>'), ['<a>', Promise.resolve(h('p', null, '🍵 &copy;'))], 2, raw('</main>')];
    const reader = renderSequence(work => {
        opens++; signal = work;
        return {
            async next() { const index = nexts++; return { done: index === values.length, value: values[index] }; },
            async return() { returns++; return { done: true }; }
        };
    }, { signal: external.signal }).getReader();
    await later(); assert.equal(opens, 0); assert.equal(nexts, 0);
    const expected = ['<main>', '&lt;a&gt;<p>🍵 &amp;copy;</p>', '2', '</main>'];
    for (let i = 0; i < expected.length; i++) {
        const chunk = await reader.read();
        assert.equal(chunk.done, false); assert.equal(decode(chunk.value), expected[i]);
        await later(); assert.equal(nexts, i + 1);
    }
    assert.equal((await reader.read()).done, true);
    assert.equal(opens, 1); assert.equal(nexts, 5); assert.equal(returns, 0);
    assert.equal(signal.aborted, false);
    assert.equal(getEventListeners(external.signal, 'abort').length, 0);
});

test('async generator resolves children without registering progressive swaps', async () => {
    const result = renderSequence(async function* () {
        yield h(Suspense, { fallback: 'ignored' }, Promise.resolve(h('b', null, '<tea>')));
        yield h('p', null, 'done');
    });
    assert.equal(await new Response(result).text(), '<b>&lt;tea&gt;</b><p>done</p>');
    assert.equal(await new Response(renderToStream((async function* () { yield 'unused'; })())).text(),
        '[object AsyncGenerator]');
});

test('pre-abort and cancel before first demand never open the source', async () => {
    let calls = 0;
    const factory = () => { calls++; throw Error('unused'); };
    const abort = new AbortController(); const reason = new Error('already stopped');
    abort.abort(reason);
    await assert.rejects(renderSequence(factory, { signal: abort.signal }).getReader().read(), error => error === reason);
    await renderSequence(factory).cancel('unused');
    await later(); assert.equal(calls, 0);
    assert.throws(() => renderSequence(null), /iterator factory/);
});

test('slow reader never pulls another item while next or child render is pending', async () => {
    const next = gate(), fragment = gate();
    let nexts = 0, returns = 0;
    const reader = renderSequence(() => ({
        next() { nexts++; return next.promise; },
        return() { returns++; return { done: true }; }
    })).getReader();
    const reading = reader.read();
    await later(); assert.equal(nexts, 1);
    next.resolve({ done: false, value: fragment.promise });
    await later(); assert.equal(nexts, 1);
    fragment.resolve(h('p', null, 'ready'));
    assert.equal(decode((await reading).value), '<p>ready</p>');
    await later(); assert.equal(nexts, 1);
    await reader.cancel(); assert.equal(returns, 1);
});

test('cancel waits exactly once for a cursor acquired during synchronous cancellation', async () => {
    const cleanup = gate();
    let reader, cancelled, finished = false, nexts = 0, returns = 0, work;
    reader = renderSequence(signal => {
        work = signal;
        cancelled = reader.cancel('cancelled during factory').then(() => { finished = true; });
        return {
            next() { nexts++; return { done: true }; },
            async return() { returns++; await cleanup.promise; return { done: true }; }
        };
    }).getReader();
    assert.equal((await reader.read()).done, true);
    await later();
    assert.equal(nexts, 0); assert.equal(returns, 1); assert.equal(finished, false);
    assert.equal(work.reason, 'cancelled during factory');
    cleanup.resolve(); await cancelled; assert.equal(returns, 1);
});

test('abort while acquiring cursor or reading done/value does not start further work', async () => {
    for (const at of ['factory', 'next getter', 'done', 'value']) {
        const abort = new AbortController(); const reason = new Error(at);
        let nexts = 0, returns = 0, valueReads = 0, lazyReads = 0;
        const reader = renderSequence(() => {
            if (at === 'factory') abort.abort(reason);
            return {
                get next() {
                    if (at === 'next getter') abort.abort(reason);
                    return () => {
                        nexts++;
                        return {
                            get done() { if (at === 'done') abort.abort(reason); return false; },
                            get value() {
                                valueReads++;
                                if (at === 'value') abort.abort(reason);
                                return { get then() { lazyReads++; throw Error('unused'); } };
                            }
                        };
                    };
                },
                return() { returns++; return { done: true }; }
            };
        }, { signal: abort.signal }).getReader();
        await assert.rejects(reader.read(), error => error === reason);
        await later();
        assert.equal(nexts, ['factory','next getter'].includes(at) ? 0 : 1);
        assert.equal(valueReads, at === 'value' ? 1 : 0);
        assert.equal(lazyReads, 0); assert.equal(returns, 1);
        assert.equal(getEventListeners(abort.signal, 'abort').length, 0);
    }
});

test('external abort rejects pending reader promptly without waiting for noncooperative next or return', async () => {
    const abort = new AbortController(), next = gate(), cleanup = gate();
    let calls = 0, returns = 0, work;
    const reader = renderSequence(signal => {
        work = signal;
        return { next() { calls++; return next.promise; }, return() { returns++; return cleanup.promise; } };
    }, {signal:abort.signal}).getReader();
    const pending = reader.read();
    await later(); assert.equal(calls, 1);
    const reason = new Error('disconnect'); abort.abort(reason);
    await assert.rejects(pending, error => error === reason);
    await later();
    assert.equal(work.reason, reason); assert.equal(returns, 1);
    assert.equal(getEventListeners(abort.signal,'abort').length,0);
    next.resolve({ done:false, value:Promise.reject(Error('discarded late child')) });
    cleanup.resolve({done:true});
    await later(); assert.equal(calls,1);
});

test('explicit cancel waits for return and propagates exact rejection while rendering', async () => {
    const fragment = gate(), cleanup = gate();
    let returns = 0, work;
    const reader = renderSequence(signal => {
        work = signal;
        return {
            next() { return Promise.resolve({done:false,value:fragment.promise}); },
            return() { returns++; return cleanup.promise; }
        };
    }).getReader();
    const pending = reader.read(); await later();
    const reason = new Error('cleanup failed');
    const cancelled = reader.cancel('stop'); const rejection = assert.rejects(cancelled,error=>error===reason);
    assert.equal((await pending).done,true); await later();
    assert.equal(returns,1); assert.equal(work.reason,'stop');
    cleanup.reject(reason); await rejection;
    fragment.reject(Error('late render failure')); await later();
});

test('factory/next/render failure keeps primary error and observes return failure', async () => {
    const original = console.error, logs = [];
    console.error = (...args) => logs.push(args);
    try {
        for (const at of ['factory','next throw','next reject','render','invalid result']) {
            let returns = 0;
            const primary = new Error(at), secondary = new Error('cleanup');
            const reader = renderSequence(() => {
                if (at === 'factory') throw primary;
                return {
                    next() {
                        if (at === 'next throw') throw primary;
                        if (at === 'next reject') return Promise.reject(primary);
                        if (at === 'invalid result') return 1;
                        return { done:false,value:{toString(){throw primary;}} };
                    },
                    return() { returns++; return Promise.reject(secondary); }
                };
            }).getReader();
            await assert.rejects(reader.read(),error=>at==='invalid result'?error instanceof TypeError && error.message === 'Iterator next() must return an iterator result':error===primary);
            await later(); assert.equal(returns,at==='factory'?0:1);
        }
        assert.equal(logs.length,4);
        assert(logs.every(([message,error])=>message.includes('cleanup failed') && error.message==='cleanup'));
        const malformed = renderSequence(() => Promise.reject(Error('invalid factory'))).getReader();
        await assert.rejects(malformed.read(),/must return an iterator/);
        await later();
    } finally { console.error = original; }
});

test('ordered UTF-8 combines surrogate pairs split across yields without pulling ahead', async () => {
    const values = ['A\ud83c', '', Promise.resolve([null, '\udf75', '<&>']), '\ud83d', '\ud83d', '\ude03', 'Z\ud800'];
    let nexts = 0;
    const reader = renderSequence(() => ({
        next() { const i = nexts++; return Promise.resolve(i === values.length ? { done: true } : { done: false, value: values[i] }); }
    })).getReader();
    const expected = ['A', '', '🍵&lt;&amp;&gt;', '', '�', '😃', 'Z', '�'];
    for (let i = 0; i < expected.length; i++) {
        const result = await reader.read();
        assert.equal(result.done, false);
        assert.equal(decode(result.value), expected[i]);
        assert.equal(nexts, i + 1);
        await later();
        assert.equal(nexts, i + 1);
    }
    assert.equal((await reader.read()).done, true);
    assert.equal(nexts, values.length + 1);
});

test('ordered UTF-8 discards a held surrogate on cancellation, abort or producer error', async () => {
    for (const mode of ['cancel', 'abort', 'error']) {
        const external = new AbortController();
        const reason = new Error(mode);
        let nexts = 0, returns = 0, work;
        const reader = renderSequence(signal => {
            work = signal;
            return {
                next() {
                    if (++nexts === 1) return { done: false, value: '\ud83c' };
                    throw reason;
                },
                return() { returns++; return { done: true }; }
            };
        }, { signal: external.signal }).getReader();
        const first = await reader.read();
        assert.equal(first.done, false); assert.equal(first.value.length, 0);
        if (mode === 'cancel') {
            await reader.cancel(reason);
            assert.equal((await reader.read()).done, true);
        } else {
            if (mode === 'abort') external.abort(reason);
            await assert.rejects(reader.read(), error => error === reason);
        }
        await later();
        assert.equal(returns, 1);
        assert.equal(work.reason, reason);
        assert.equal(nexts, mode === 'error' ? 2 : 1);
    }
});

test('synchronous generators stream one item at a time and release on cancellation or EOF', async () => {
    for (const mode of ['cancel', 'complete', 'error']) {
        const seen = [];
        const primary = Error('row failed');
        const reader = renderSequence(function* (work) {
            try {
                seen.push('first');
                yield '<tea>';
                work.throwIfAborted();
                seen.push('second');
                if (mode === 'error') throw primary;
                yield [h('p', null, 'done'), Promise.resolve('&copy;')];
            } finally { seen.push('closed'); }
        }).getReader();
        await later();
        assert.deepEqual(seen, []);
        assert.equal(decode((await reader.read()).value), '&lt;tea&gt;');
        await later();
        assert.deepEqual(seen, ['first']);
        if (mode === 'cancel') await reader.cancel();
        else if (mode === 'error') await assert.rejects(reader.read(), error => error === primary);
        else {
            assert.equal(decode((await reader.read()).value), '<p>done</p>&amp;copy;');
            assert.equal((await reader.read()).done, true);
        }
        assert.deepEqual(seen, mode === 'cancel' ? ['first', 'closed'] : ['first', 'second', 'closed']);
    }
});

test('ordinary iterator factory works directly while bare arrays still reject', async () => {
    assert.equal(await new Response(renderSequence(() => ['<one>', 'two'].values())).text(), '&lt;one&gt;two');
    await assert.rejects(renderSequence(() => ['not an iterator']).getReader().read(), /must return an iterator/);
});

test('explicit cancel observes a synchronous return failure exactly once', async () => {
    const reason = Error('cursor close failed');
    let returns = 0;
    const reader = renderSequence(() => ({
        next() { return { done: false, value: 'row' }; },
        return() { returns++; throw reason; }
    })).getReader();
    assert.equal(decode((await reader.read()).value), 'row');
    await assert.rejects(reader.cancel(), error => error === reason);
    assert.equal(returns, 1);
});
