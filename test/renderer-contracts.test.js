import { test } from 'node:test';
import assert from 'node:assert/strict';
import { h, renderArray, raw, htmlResponse, renderToStream, renderSequence, sequenceResponse,
    Suspense, enableA11yWarnings, disableA11yWarnings, use } from '../src/index.js';
import { jsx } from '../src/jsx-runtime.js';
import { checkA11y } from '../src/core/a11y.js';

const text = stream => new Response(stream).text();
const turn = () => new Promise(resolve => setImmediate(resolve));

function replaceHost(t, name, value) {
    const before = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
    t.after(() => Object.defineProperty(globalThis, name, before));
}

test('automatic JSX accepts missing props; unsupported element types discard eager children', () => {
    assert.equal(String(jsx('b')), '<b></b>');
    assert.equal(String(h(null, null, Promise.reject(Error('unused child')))), '');
});

test('sparse lists skip missing entries and preserve trusted values', () => {
    const items = new Array(4);
    items[1] = 'a';
    items[3] = 'b';
    assert.equal(renderArray(items, value => value.toUpperCase()), 'AB');
    const source = raw('<b>one</b>');
    assert.equal(raw(source), source);
});

test('numeric attribute aliases and plugins without hooks produce ordinary HTML', () => {
    assert.equal(String(h('label', { className: 1, htmlFor: 2 })), '<label class="1" for="2"></label>');
    const remove = use({ name: 'metadata-only' });
    try { assert.equal(String(h('p', null, 'ok')), '<p>ok</p>'); } finally { remove(); }
});

test('accessibility warnings handle missing props and descriptors that disappear during enumeration', t => {
    const warnings = [];
    const log = t.mock.method(console, 'warn', message => warnings.push(message));
    enableA11yWarnings();
    try { h('img', null); } finally { disableA11yWarnings(); }
    assert.equal(log.mock.callCount(), 1);
    assert.match(warnings[0], /missing an alt/);
    for (const [tag, props, expected] of [['img', 'not an object', 1], ['div', null, 0],
        ['html', null, 1], ['html', { dir: 'rtl' }, 1], ['iframe', null, 1], [null, null, 0], ['span', {}, 0]]) {
        const messages = [];
        checkA11y(tag, props, msg => messages.push(msg));
        assert.equal(messages.length, expected);
    }
    for (const [tag, key, expected] of [['div', 'onClick', 0], ['html', 'lang', 1], ['iframe', 'title', 1], ['button', 'tabindex', 0]]) {
        let descriptors = 0;
        const props = new Proxy({ [key]: '1' }, {
            getOwnPropertyDescriptor(target, prop) {
                if (prop === key && descriptors++ > 0) return undefined;
                return Reflect.getOwnPropertyDescriptor(target, prop);
            }
        });
        const messages = [];
        checkA11y(tag, props, msg => messages.push(msg));
        assert.equal(messages.length, expected);
    }
});

test('both response helpers reject host-accepted invalid status and reason before opening the body', t => {
    // Some Fetch implementations accept values Node rejects. Model that host
    // boundary, not the validator; neither renderer may touch application work.
    replaceHost(t, 'Response', class PermissiveResponse {
        constructor(_body, { status = 200, statusText = '' }) { return { status, statusText }; }
    });
    for (const helper of [htmlResponse, sequenceResponse]) {
        for (const status of [199, 600]) {
            assert.throws(() => helper(() => assert.fail('opened invalid response'), { status }), RangeError);
        }
        assert.throws(() => helper(() => assert.fail('opened invalid response'), { statusText: 'bad\nreason' }), TypeError);
    }
});

test('a host body-construction failure cancels an unlocked stream; cancellation failure never hides the original error', async t => {
    const primary = Error('cannot attach body');
    const NativeResponse = Response;
    let body, locked, cancelCalls;
    replaceHost(t, 'Response', class extends NativeResponse {
        constructor(value, options) {
            super(null, options);
            if (!value) return;
            body = value;
            const cancel = body.cancel.bind(body);
            body.cancel = (...args) => { cancelCalls++; return cancel(...args); };
            if (locked) body.getReader();
            throw primary;
        }
    });
    for (const helper of [htmlResponse, sequenceResponse]) {
        for (locked of [false, true]) {
            cancelCalls = 0;
            assert.throws(() => helper(() => 'unused'), error => error === primary);
            assert.equal(cancelCalls, 1);
            assert.equal(body.locked, locked);
            if (!locked) assert.equal((await body.getReader().read()).done, true);
        }
    }
    await turn();
});

test('unregistered marker-like text does not consume a real boundary', async () => {
    const unused = '<div data-lume-boundary="999" style="display:contents">';
    const output = await text(renderToStream(() => h('main', null, raw(unused + '</div>'),
        Suspense({ children: Promise.resolve('visible') }), h('title', null, 'A'.repeat(60)))));
    assert.ok(output.includes(unused));
    assert.match(output, /<template data-lume-chunk="0">visible<\/template>/);
    assert.ok(output.includes('<title>' + 'A'.repeat(60) + '</title>'));
});

test('a failing root becomes a stream read error; synchronous cancellation during root normalization wins', async () => {
    const primary = Error('root coercion');
    await assert.rejects(text(renderToStream({ toString() { throw primary; } })), error => error === primary);
    const stop = new AbortController();
    const root = { toString() { stop.abort(primary); return 'unwanted'; } };
    await assert.rejects(text(renderToStream(root, {}, { signal: stop.signal })), error => error === primary);
});

test('synchronous and async boundary replacements can abort during their own serialization', async () => {
    for (const mode of ['value', 'promise', 'throw']) {
        const abort = new AbortController(), reason = Error('aborted in replacement');
        const value = { toString() {
            abort.abort(reason);
            if (mode === 'throw') throw Error('secondary replacement failure');
            return 'unused';
        } };
        const reader = renderToStream(() => Suspense({
            children: Promise.reject(Error('primary')), fallback: 'pending',
            onError: () => mode === 'promise' ? [value, Promise.resolve('later')] : value
        }), {}, { signal: abort.signal }).getReader();
        assert.match(new TextDecoder().decode((await reader.read()).value), /pending/);
        await assert.rejects(reader.read(), error => error === reason);
    }
});

test('cancel while resolving the final async row never emits a late value', async () => {
    let entered, resolve, cleanup = 0;
    const started = new Promise(r => { entered = r; });
    const value = new Promise(r => { resolve = r; });
    const reader = renderSequence(() => ({
        next() { return { done: false, value }; },
        return() { cleanup++; return { done: true }; }
    }), { render(row) { entered(); return row; } }).getReader();
    const first = reader.read();
    await started;
    await reader.cancel();
    resolve('late');
    assert.equal((await first).done, true);
    assert.deepEqual(await reader.read(), { value: undefined, done: true });
    await turn();
    assert.equal(cleanup, 1);
});

test('iterator cleanup accepts callable results and never replaces the original error when logging fails', async t => {
    let closed = 0;
    const reader = renderSequence(() => ({
        next() { const result = () => {}; result.done = true; return result; }
    })).getReader();
    assert.equal((await reader.read()).done, true);
    t.mock.method(console, 'error', () => { throw Error('log destination closed'); });
    const primary = Error('row failed');
    const failed = renderSequence(() => ({
        next() { throw primary; },
        return() { closed++; throw Error('cursor failed to close'); }
    })).getReader();
    await assert.rejects(failed.read(), error => error === primary);
    await assert.rejects(failed.closed, error => error === primary);
    await turn();
    assert.equal(closed, 1);
});

test('a stream adapter may deliver an already-scheduled pull and repeat cancellation after the cursor stops', async t => {
    // Native WHATWG streams suppress these late notifications. Capture the
    // source supplied to a real stream to test the defensive adapter contract.
    const NativeStream = ReadableStream;
    let source, closes = 0, pulls = 0;
    replaceHost(t, 'ReadableStream', class extends NativeStream {
        constructor(handlers, ...options) { super(handlers, ...options); source = handlers; }
    });
    const stream = renderSequence(() => ({
        next() { pulls++; return { value: 'one' }; },
        return() { closes++; return { done: true }; }
    }));
    const reader = stream.getReader();
    assert.equal(new TextDecoder().decode((await reader.read()).value), 'one');
    const stop = reader.cancel('stop');
    await Promise.all([source.pull(), source.cancel('again'), stop]);
    assert.deepEqual({ pulls, closes }, { pulls: 1, closes: 1 });
    assert.equal((await reader.read()).done, true);
});
