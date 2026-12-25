import assert from 'node:assert/strict';
import { once } from 'node:events';
import { parse } from 'parse5';
import { createApp } from './build/app.js';

let release;
let signal;
let loads = 0;
const app = createApp({
    formStatus(requestSignal) {
        loads++;
        signal = requestSignal;
        return new Promise((resolve, reject) => {
            release = resolve;
            signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        });
    }
});
app.set('env', 'test');
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const get = (path, init) => fetch(origin + path, { signal: AbortSignal.timeout(5000), ...init });
const attr = (node, name) => node?.attrs?.find(item => item.name === name)?.value;
const all = (node, predicate) => [ ...(predicate(node) ? [node] : []),
    ...(node.childNodes ?? []).flatMap(child => all(child, predicate)) ];
const byId = (tree, id) => all(tree, node => attr(node, 'id') === id)[0];
const text = node => node.nodeName === '#text' ? node.value : (node.childNodes ?? []).map(text).join('');
function checkForm(tree, { note, topics, notify }) {
    const form = byId(tree, 'request');
    assert(form);
    assert.equal(attr(form, 'method'), 'post');
    assert.equal(attr(form, 'action'), '/form/preview');
    assert.equal(text(byId(form, 'note')), note);
    const select = byId(form, 'topics');
    assert.equal(attr(select, 'multiple'), '');
    assert.deepEqual(all(select, node => node.tagName === 'option' && attr(node, 'selected') !== undefined)
        .map(node => attr(node, 'value')), topics);
    const [checkbox] = all(form, node => attr(node, 'name') === 'notify');
    assert.equal(attr(checkbox, 'checked') !== undefined, notify);
    assert.equal(all(form, node => attr(node, 'data-lume-boundary') !== undefined).length, 0);
}

try {
    const css = await get('/form.css');
    assert.equal(css.status, 200);
    assert.match(css.headers.get('content-type'), /^text\/css/);
    assert.match(await css.text(), /\.field label/);
    const head = await get('/form', { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    assert.equal(loads, 0);

    const streamed = await get('/form');
    assert.equal(streamed.status, 200);
    const reader = streamed.body.getReader();
    const decoder = new TextDecoder();
    let shell = '';
    while (!shell.includes('</script>')) {
        const part = await reader.read();
        assert(!part.done);
        shell += decoder.decode(part.value, { stream: true });
    }
    const tree = parse(shell);
    checkForm(tree, { note: '\nFictional <note> & details', topics: ['stock'], notify: true });
    const [marker] = all(tree, node => attr(node, 'data-lume-boundary') !== undefined);
    assert.equal(marker.parentNode.tagName, 'section');
    assert.equal(signal.aborted, false);
    assert.doesNotMatch(shell, /Available for preview/);
    const nonce = /script-src 'nonce-([^']+)'/.exec(streamed.headers.get('content-security-policy'))[1];
    assert.equal(attr(all(tree, n => n.tagName === 'script')[0], 'nonce'), nonce);
    // Submit an ordinary encoded form while availability is still pending.
    const note = '\nChanged </textarea><i data-inert>note</i> & "quoted"';
    const form = new URLSearchParams([['note', note], ['topic', 'billing'], ['topic', 'other']]);
    const submitted = await get('/form/preview', { method: 'POST', body: form });
    assert.equal(submitted.status, 200);
    assert.equal(submitted.headers.get('content-security-policy'), "default-src 'none'; script-src 'none'; style-src 'self'; form-action 'self'");
    const preview = parse(await submitted.text());
    checkForm(preview, { note, topics: ['billing', 'other'], notify: false });
    assert.equal(all(preview, n => attr(n, 'data-inert') !== undefined).length, 0);
    assert.match(text(preview), /Preview only; not saved/);
    release('Available for preview');
    let late = '';
    for (;;) {
        const part = await reader.read();
        if (part.done) break;
        late += decoder.decode(part.value, { stream: true });
    }
    late += decoder.decode();
    assert.match(late, /Available for preview/);
    assert.doesNotMatch(late, /<form|<textarea|<select/);
    assert.ok(late.includes('<script nonce="' + nonce + '">'));

    const awaiting = get('/form?buffered=1');
    const deadline = Date.now() + 5000;
    while (loads < 2 && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(loads, 2, 'buffered status started');
    release('Available for preview');
    const buffered = await awaiting;
    assert.equal(buffered.status, 200);
    assert.equal(buffered.headers.get('content-security-policy'), "default-src 'none'; script-src 'none'; style-src 'self'; form-action 'self'");
    const html = await buffered.text();
    assert.doesNotMatch(html, /data-lume-boundary|<script/);
    checkForm(parse(html), { note: '\nFictional <note> & details', topics: ['stock'], notify: true });

    const invalid = await get('/form/preview', { method: 'POST', body: new URLSearchParams([['note', 'ok'], ['topic', 'unknown']]) });
    assert.equal(invalid.status, 400);
    const duplicate = await get('/form/preview', { method: 'POST', body: new URLSearchParams([['note', 'ok'], ['topic', 'stock'], ['topic', 'stock']]) });
    assert.equal(duplicate.status, 400);
    const oversized = await get('/form/preview', { method: 'POST', body: new URLSearchParams([['note', 'x'.repeat(5000)]]) });
    assert.equal(oversized.status, 413);
    console.log('Actual HTTP: early native form, separate late status, nonce CSP, escaped multiline/repeated POST values, script-free buffered mode and invalid/duplicate selection rejection.');
} finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
}
