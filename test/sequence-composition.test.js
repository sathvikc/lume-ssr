import assert from 'node:assert/strict';
import test from 'node:test';
import { h, raw, renderSequence, sequenceResponse, Suspense } from '../src/index.js';

const decode = ({ value }) => new TextDecoder().decode(value);
const tick = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}

function source(events, values, { fail, held, returned } = {}) {
    return signal => {
        events.push('open');
        let index = 0;
        return {
            async next() {
                events.push('next:' + index);
                if (held) await held.promise;
                signal.throwIfAborted();
                if (fail && index === 1) throw fail;
                if (index === values.length) return { done: true };
                return { done: false, value: values[index++] };
            },
            async return() {
                events.push('return');
                assert.equal(signal.aborted, true);
                await returned?.promise;
                return { done: true };
            }
        };
    };
}
test('composition is lazy and directly maps one cursor value per pull', async () => {
    const events = [];
    const response = sequenceResponse(source(events, [{ label: '<tea>' }, { label: '&coffee' }]), {
        before(signal) { assert.equal(signal.aborted, false); events.push('before'); return raw('<ul>'); },
        render(row, signal) {
            assert.equal(signal.aborted, false);
            events.push('render:' + row.label);
            return h('li', null, row.label);
        },
        after() { events.push('after'); return raw('</ul><p>Complete</p>'); },
        status: 202, statusText: 'Accepted', headers: { 'x-test': 'order' }
    });
    assert.equal(response.status, 202);
    assert.equal(response.statusText, 'Accepted');
    assert.equal(response.headers.get('x-test'), 'order');
    assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
    const reader = response.body.getReader();
    await tick();
    assert.deepEqual(events, []);
    assert.equal(decode(await reader.read()), '<ul>');
    await tick();
    assert.deepEqual(events, ['before']);
    assert.equal(decode(await reader.read()), '<li>&lt;tea&gt;</li>');
    await tick();
    assert.deepEqual(events, ['before', 'open', 'next:0', 'render:<tea>']);
    assert.equal(decode(await reader.read()), '<li>&amp;coffee</li>');
    assert.equal(decode(await reader.read()), '</ul><p>Complete</p>');
    assert.deepEqual(await reader.read(), { done: true, value: undefined });
    assert.deepEqual(events, ['before','open','next:0','render:<tea>','next:1','render:&coffee','next:2','after']);
});

test('composition escapes callback strings and preserves split Unicode', async () => {
    const events = [];
    const body = renderSequence(source(events, [1, 2, 3]), {
        before: () => ['<before>', '\ud83c'],
        render: row => row === 1 ? [] : row === 2 ? '\udf75' : ['&', '\ud83d'],
        after: async () => ['\ude00', '<after>', h(Suspense, { fallback: 'unused' }, Promise.resolve('!'))]
    });
    assert.equal(await new Response(body).text(), '&lt;before&gt;🍵&amp;😀&lt;after&gt;!');
    assert.deepEqual(events, ['open', 'next:0', 'next:1', 'next:2', 'next:3']);
    const res = sequenceResponse(source([], []), {
        before: () => h('p', null, 'empty'), after: () => '\ud83c',
        headers: new Headers({ 'Content-Type': 'application/xhtml+xml' })
    });
    assert.equal(res.headers.get('content-type'), 'application/xhtml+xml');
    assert.equal(await res.text(), '<p>empty</p>�');
});

test('invalid response metadata and callbacks start no work', async () => {
    const never = () => assert.fail('work started');
    for (const init of [{status:204}, {status:205}, {status:304}, {status:199}, {status:600},
        {statusText:'bad\r\n'}, {headers:{'bad name':'x'}}, {before:'invalid'}, {after:null}, {render:1}]) {
        assert.throws(() => sequenceResponse(never, { before: never, render: never, after: never, ...init }));
    }
    const abort = new AbortController();
    const reason = Error('already gone');
    abort.abort(reason);
    await assert.rejects(sequenceResponse(never, { signal: abort.signal, before: never, after: never }).text(), error => error === reason);
    await sequenceResponse(never, { before: never, after: never }).body.cancel();
});

test('cancel pending shell never opens the cursor', async () => {
    const events = [], gate = deferred();
    let signal;
    const reader = renderSequence(source(events, ['row']), {
        before(work) { signal = work; events.push('before'); return gate.promise; },
        after() { assert.fail('completion ran'); }
    }).getReader();
    const pending = reader.read();
    await tick();
    await reader.cancel('gone');
    assert.equal(signal.reason, 'gone');
    gate.reject(Error('late shell rejection'));
    assert.deepEqual(await pending, { done: true, value: undefined });
    await tick();
    assert.deepEqual(events, ['before']);
});

test('direct custom cursor receives return exactly once on next and mapper failures', async () => {
    for (const where of ['next', 'render']) {
        const reason = Error(where), events = [];
        const reader = renderSequence(source(events, ['first', 'second'], { fail: where === 'next' ? reason : null }), {
            before: () => raw('<main>'),
            render(value) { if (where === 'render' && value === 'second') throw reason; return value; },
            after() { assert.fail('completion ran'); }
        }).getReader();
        assert.equal(decode(await reader.read()), '<main>');
        assert.equal(decode(await reader.read()), 'first');
        await assert.rejects(reader.read(), error => error === reason);
        await tick();
        assert.deepEqual(events, ['open','next:0','next:1','return']);
    }
});

test('cancel while pending next directly returns the cursor without waiting on next', async () => {
    const held = deferred(), returned = deferred(), events = [];
    const reader = sequenceResponse(source(events, ['row'], { held, returned }), {
        before: () => 'shell',
        render() { assert.fail('mapping after stop'); },
        after() { assert.fail('completion ran'); }
    }).body.getReader();
    assert.equal(decode(await reader.read()), 'shell');
    const pending = reader.read();
    await tick();
    let canceled = false;
    const cancel = reader.cancel('disconnect').then(() => { canceled = true; });
    await tick();
    assert.deepEqual(events, ['open','next:0','return']);
    assert.equal(canceled, false);
    returned.resolve();
    await cancel;
    assert.equal(canceled, true);
    held.resolve();
    assert.deepEqual(await pending, { done: true, value: undefined });
    await tick();
    assert.deepEqual(events, ['open','next:0','return']);
});

test('abort pending row rendering errors the body and returns the cursor', async () => {
    const events = [], abort = new AbortController(), gate = deferred();
    const failure = Error('disconnect');
    let signal;
    const reader = sequenceResponse(source(events, ['row']), {
        signal: abort.signal,
        render(value, work) { signal = work; events.push(value); return gate.promise; },
        after() { assert.fail('completion ran'); }
    }).body.getReader();
    const pending = reader.read();
    await tick();
    assert.deepEqual(events, ['open','next:0','row']);
    abort.abort(failure);
    await assert.rejects(pending, error => error === failure);
    assert.equal(signal.reason, failure);
    gate.reject(Error('late rendering rejection'));
    await tick();
    assert.deepEqual(events, ['open','next:0','row','return']);
});

test('completion failure or abort does not return exhausted cursor', async () => {
    for (const mode of ['throw','abort','cancel']) {
        const reason = Error(mode), events = [], gate = deferred(), abort = new AbortController();
        let signal;
        const reader = sequenceResponse(source(events, []), {
            signal: abort.signal,
            after(work) {
                signal = work;
                events.push('after');
                if (mode === 'throw') throw reason;
                return gate.promise;
            }
        }).body.getReader();
        const pending = reader.read();
        if (mode === 'throw') pending.catch(() => {});
        await tick();
        assert.deepEqual(events, ['open','next:0','after']);
        if (mode === 'cancel') {
            await reader.cancel(reason);
            assert.deepEqual(await pending, { done: true, value: undefined });
        } else {
            if (mode === 'abort') abort.abort(reason);
            await assert.rejects(pending, error => error === reason);
        }
        assert.equal(signal.reason, reason);
        if (mode !== 'throw') gate.reject(Error('late footer rejection'));
        await tick();
        assert.deepEqual(events, ['open','next:0','after']);
    }
});

test('synchronous cancellation inside each callback discards started promise without next work', async () => {
    for (const phase of ['before','render','after']) {
        const abort = new AbortController(), reason = Error(phase), events = [];
        const options = { signal: abort.signal, [phase]() { abort.abort(reason); return Promise.reject(Error('discard')); } };
        const reader = renderSequence(source(events, phase === 'after' ? [] : ['row']), options).getReader();
        await assert.rejects(reader.read(), error => error === reason);
        await tick();
        const expected = phase === 'before' ? [] : phase === 'after' ? ['open','next:0'] : ['open','next:0','return'];
        assert.deepEqual(events, expected);
    }
});

test('an asynchronously cyclic row fails once and releases the ordered cursor', async () => {
    const events = [];
    const array = [];
    const pending = Promise.resolve(array);
    array.push(pending);
    const reader = sequenceResponse(source(events, [array]), {
        before: () => raw('<main>'),
        after() { assert.fail('completion after cycle'); }
    }).body.getReader();
    assert.equal(decode(await reader.read()), '<main>');
    await assert.rejects(reader.read(), /Cyclic asynchronous render array/);
    await tick();
    assert.deepEqual(events, ['open','next:0','return']);
});

test('cancelled row observes a later cyclic resolution and its eager rejection', async () => {
    const events = [], gate = deferred(), late = deferred();
    const reader = sequenceResponse(source(events, ['row']), {
        render: () => gate.promise
    }).body.getReader();
    const pending = reader.read();
    await tick();
    await reader.cancel('disconnect');
    assert.deepEqual(await pending, { done: true, value: undefined });
    const arr = [];arr.push(Promise.resolve(arr), late.promise);
    gate.resolve(arr);
    await tick();late.reject(Error('late sibling'));
    await tick();
    assert.deepEqual(events, ['open','next:0','return']);
});
