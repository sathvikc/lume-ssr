import assert from 'node:assert/strict';
import { h, htmlResponse, renderToStream, renderToString, Suspense } from 'lume-ssr';

function deferred() {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}

const turn = () => new Promise(resolve => setTimeout(resolve, 0));
const decoder = new TextDecoder();
const chunk = async reader => decoder.decode((await reader.read()).value);

// Direct Fetch and Streams APIs, separate from the HTTP server's buffering.
const response = htmlResponse(() => h('p', null, '<data>'), {
    status: 202, headers: { 'x-check': 'direct' }
});
assert.equal(response.status, 202);
assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
assert.equal(response.headers.get('x-check'), 'direct');
assert.equal(await response.text(), '<p>&lt;data&gt;</p>');
assert.equal(htmlResponse('ok', { headers: { 'content-type': 'text/plain' } })
    .headers.get('content-type'), 'text/plain');
assert.equal(await renderToString(h('i', null, [Promise.resolve([Promise.resolve('<')]), '&'])),
    '<i>&lt;&amp;</i>');

// Check native Fetch metadata validation, not only successful rendering.
// A rejected ResponseInit must not start a component; duplicate cookies and
// native normalization must survive the metadata-only validation response.
let starts = 0;
const component = () => { starts++; return h('p', null, '<data>'); };
for (const init of [{ status: 204 }, { status: 205 }, { status: 304 },
    { status: 99 }, { status: 101 }, { status: 600 }, { statusText: 'bad\n' },
    { statusText: 'bad\r' }, { statusText: 'bad\0' }, { statusText: 'bad\x7f' },
    { statusText: '\u2603' }, { headers: { 'bad name': 'x' } }]) {
    assert.throws(() => htmlResponse(component, init));
    assert.equal(starts, 0);
}
const headers = [['Set-Cookie', 'a=1; Path=/'], ['Set-Cookie', 'b=2; Path=/'],
    ['Content-Type', 'text/custom'], ['X-Check', '  native  ']];
const native = new Response(null, { status: 201, statusText: 'Cr\xe9ated\t', headers });
let conversions = 0, textConversions = 0;
const valid = htmlResponse(component, {
    status: { valueOf() { conversions++; return 201; } },
    statusText: { toString() { textConversions++; return 'Cr\xe9ated\t'; } }, headers
});
assert.equal(conversions, 1);
assert.equal(textConversions, 1);
assert.equal(starts, 1);
assert.equal(valid.status, native.status);
assert.equal(valid.statusText, native.statusText);
assert.deepEqual([...valid.headers], [...native.headers]);
assert.deepEqual(valid.headers.getSetCookie(), ['a=1; Path=/', 'b=2; Path=/']);
assert.equal(await valid.text(), '<p>&lt;data&gt;</p>');
for (const init of [{ status: 304 }, { status: 101 }, { statusText: 'bad\n' }]) {
    assert.throws(() => htmlResponse([Promise.reject(new Error('started already'))], init));
}
await turn();

const controller = new AbortController();
const reason = { kind: 'cancel-render' };
const direct = htmlResponse(() => new Promise(() => {}), { signal: controller.signal });
const directBody = direct.text();
controller.abort(reason);
await assert.rejects(directBody, error => error === reason);
assert.equal(controller.signal.reason, reason);

const pending = deferred();
let recoveries = 0;
const patch = () => h(Suspense, {
    fallback: 'waiting', onError() { recoveries++; return '<recovered>'; }
}, pending.promise);
const proto = ReadableStreamDefaultController.prototype;
const enqueue = proto.enqueue;
let writes = 0;
proto.enqueue = function (value) {
    writes++;
    return enqueue.call(this, value);
};
try {
    const reader = renderToStream(patch).getReader();
    await turn();
    assert.equal(writes, 0);
    assert.match(await chunk(reader), />waiting<\/div>/);
    assert.equal(writes, 1);
    pending.reject(new Error('controlled failure'));
    await turn();
    assert.equal(recoveries, 0);
    assert.equal(writes, 1);
    assert.match(await chunk(reader), /&lt;recovered&gt;/);
    assert.equal(recoveries, 1);
    assert.equal(writes, 2);
    assert.ok((await reader.read()).done);

    const abandoned = deferred();
    const stopped = renderToStream(() => h(Suspense, {
        fallback: 'cancel me', onError() { recoveries++; return 'late'; }
    }, abandoned.promise)).getReader();
    await chunk(stopped);
    const waiting = stopped.read();
    const cancelReason = { kind: 'reader-cancel' };
    await stopped.cancel(cancelReason);
    const previousWrites = writes;
    abandoned.reject(new Error('abandoned'));
    assert.ok((await waiting).done);
    await turn();
    assert.equal(recoveries, 1);
    assert.equal(writes, previousWrites);
} finally {
    proto.enqueue = enqueue;
}

// Real loopback HTTP with each runtime's Fetch-native server. Test input and
// assertions are shared; the listener and shutdown APIs are the only adapters.
const tasks = new Map();
const disconnected = deferred();
let lateRecovery = 0;
const handler = req => {
    const url = new URL(req.url);
    const id = url.pathname.slice(1);
    if (id === 'buffered') {
        return htmlResponse(() => h('table', {}, h('tbody', {}, h(Suspense, {
            fallback: 'not sent',
            onError: () => h('tr', {}, h('td', {}, 'safe <recovery>'))
        }, Promise.reject(new Error('controlled'))))), {
            progressive: false,
            signal: req.signal,
            status: 203,
            headers: { 'content-security-policy': "script-src 'none'" }
        });
    }
    const task = tasks.get(id);
    if (!task) return new Response('Not found', { status: 404 });
    if (id === 'disconnect') {
        req.signal.addEventListener('abort', () => disconnected.resolve(req.signal.aborted), { once: true });
    }
    return htmlResponse(() => h('article', {}, h(Suspense, {
        fallback: 'waiting-' + id,
        onError: () => {
            if (id === 'disconnect') lateRecovery++;
            return '<recovered-' + id + '>';
        }
    }, task.promise)), {
        status: 201, signal: req.signal, nonce: 'nonce-' + id,
        headers: { 'x-request': id }
    });
};

let server, stop, port;
const hostname = '127.0.0.1';
if (typeof Bun !== 'undefined') {
    server = Bun.serve({ hostname, port: 0, fetch: handler });
    port = server.port;
    stop = () => server.stop(true);
} else if (typeof Deno !== 'undefined') {
    const shutdown = new AbortController();
    server = Deno.serve({ hostname, port: 0, onListen() {}, signal: shutdown.signal }, handler);
    port = server.addr.port;
    stop = async () => { shutdown.abort(); await server.finished; };
} else {
    throw new Error('This fixture requires Bun or Deno');
}

const open = async (id, signal = AbortSignal.timeout(5000)) => {
    const response = await fetch(`http://${hostname}:${port}/${id}`, { signal });
    return response;
};
async function through(reader, marker, textDecoder) {
    // HTTP chunks may be split or coalesced by the runtime/transport.
    let html = '';
    while (!html.includes(marker)) {
        const { value, done } = await reader.read();
        assert.equal(done, false, 'Body ended before ' + marker);
        html += textDecoder.decode(value, { stream: true });
    }
    return html;
}
async function rest(reader, textDecoder) {
    let html = '';
    for (;;) {
        const { value, done } = await reader.read();
        if (done) return html + textDecoder.decode();
        html += textDecoder.decode(value, { stream: true });
    }
}
const left = deferred(), right = deferred(), drop = deferred();
tasks.set('left', left);
tasks.set('right', right);
tasks.set('disconnect', drop);
try {
    const buffer = await open('buffered');
    assert.equal(buffer.status, 203);
    assert.equal(buffer.headers.get('content-security-policy'), "script-src 'none'");
    assert.equal(await buffer.text(), '<table><tbody><tr><td>safe &lt;recovery&gt;</td></tr></tbody></table>');
    // Neither result is settled until its shell is read over actual HTTP.
    const [a, b] = await Promise.all([open('left'), open('right')]);
    assert.equal(a.status, 201);
    assert.equal(b.status, 201);
    assert.equal(a.headers.get('x-request'), 'left');
    assert.equal(b.headers.get('x-request'), 'right');
    const ar = a.body.getReader(), br = b.body.getReader();
    const ad = new TextDecoder(), bd = new TextDecoder();
    const [as, bs] = await Promise.all([through(ar, '</script>', ad), through(br, '</script>', bd)]);
    assert.match(as, /waiting-left/);
    assert.match(bs, /waiting-right/);
    assert.match(as, /nonce="nonce-left"/);
    assert.match(bs, /nonce="nonce-right"/);
    assert.doesNotMatch(as, /nonce-right|waiting-right/);
    assert.doesNotMatch(bs, /nonce-left|waiting-left/);
    right.reject(new Error('controlled'));
    const bEnd = await rest(br, bd);
    assert.match(bEnd, /&lt;recovered-right&gt;/);
    assert.match(bEnd, /nonce="nonce-right"/);
    left.resolve('<complete-left> 日本');
    const aEnd = await rest(ar, ad);
    assert.match(aEnd, /&lt;complete-left&gt; 日本/);
    assert.match(aEnd, /nonce="nonce-left"/);
    assert.doesNotMatch(aEnd, /nonce-right|recovered-right/);
    assert.doesNotMatch(bEnd, /nonce-left|complete-left/);

    const abort = new AbortController();
    const close = await open('disconnect', AbortSignal.any([abort.signal, AbortSignal.timeout(5000)]));
    const dr = close.body.getReader();
    await through(dr, '</script>', new TextDecoder());
    abort.abort();
    // Observe the server request signal before releasing caller-owned work.
    let timer;
    try {
        assert.equal(await Promise.race([
            disconnected.promise,
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('Server did not report disconnect')), 4000);
            })
        ]), true);
    } finally {
        clearTimeout(timer);
    }
    drop.reject(new Error('abandoned HTTP task'));
    await turn();
    assert.equal(lateRecovery, 0);
    console.log('Direct Fetch/Streams and native HTTP fixtures passed');
} finally {
    // Ensure unfinished work doesn't keep a server alive when an assertion fails.
    for (const task of tasks.values()) task.resolve('cleanup');
    await stop();
}
