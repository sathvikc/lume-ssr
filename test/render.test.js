import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    h,
    raw,
    renderToString,
    renderArray,
    renderDocument,
    serializeState,
    SafeString
} from '../src/index.js';

test('renderToString returns a plain string for sync trees', () => {
    const out = renderToString(h('p', null, 'hi'));
    assert.equal(typeof out, 'string');
    assert.equal(out, '<p>hi</p>');
});

test('renderToString calls function components with props', () => {
    const Greet = ({ name }) => h('h1', null, `Hello ${name}`);
    assert.equal(renderToString(Greet, { name: 'Dev' }), '<h1>Hello Dev</h1>');
});

test('renderToString returns a Promise for async trees', async () => {
    const Late = async () => h('p', null, 'late');
    const out = renderToString(h('div', null, h(Late, null)));
    assert.ok(out instanceof Promise);
    assert.equal(await out, '<div><p>late</p></div>');
});

test('renderToString handles arrays of elements', () => {
    const out = renderToString([h('p', null, 'a'), h('p', null, 'b')]);
    assert.equal(out, '<p>a</p><p>b</p>');
});

test('renderToString handles arrays containing async elements', async () => {
    const Late = async () => h('p', null, 'b');
    const out = await renderToString([h('p', null, 'a'), h(Late, null)]);
    assert.equal(out, '<p>a</p><p>b</p>');
});

test('renderArray joins rendered items', () => {
    const out = renderArray([1, 2], n => h('li', null, n));
    assert.equal(out, '<li>1</li><li>2</li>');
});

test('renderArray accepts frozen data arrays with synchronous and async callbacks', async () => {
    const items = Object.freeze([Object.freeze({ label: 'Tea & coffee' }), Object.freeze({ label: '<data>' })]);
    const expected = '<li>Tea &amp; coffee</li><li>&lt;data&gt;</li>';
    const output = renderArray(items, item => h('li', null, item.label));
    assert.equal(typeof output, 'string');
    assert.equal(output, expected);
    const calls = [];
    const pending = renderArray(items, async item => {
        calls.push(item);
        return h('li', null, item.label);
    });
    assert.ok(pending instanceof Promise);
    assert.deepEqual(calls, items);
    assert.equal(await pending, expected);
    assert.equal(renderArray(Object.freeze([]), async () => 'unused'), '');
    assert.ok(Object.isFrozen(items) && items.every(Object.isFrozen));
});

test('renderArray returns empty string for non-arrays', () => {
    assert.equal(renderArray(null, () => ''), '');
});

test('raw marks trusted html', () => {
    assert.ok(raw('<b>x</b>') instanceof SafeString);
    assert.equal(renderToString(h('div', null, raw('<b>x</b>'))), '<div><b>x</b></div>');
});

test('renderDocument produces a full document', () => {
    const doc = renderDocument({ body: '<p>hi</p>' });
    assert.ok(doc.startsWith('<!DOCTYPE html>'));
    assert.ok(doc.includes('<html lang="en">'));
    assert.ok(doc.includes('<p>hi</p>'));
});

test('renderDocument escapes the lang attribute', () => {
    const doc = renderDocument({ lang: 'en"><script>alert(1)</script>' });
    assert.ok(!doc.includes('<script>alert(1)</script>'));
    assert.ok(doc.includes('lang="en&quot;&gt;&lt;script&gt;'));
});

test('serializeState emits a JSON script tag', () => {
    const tag = String(serializeState({ count: 1 }));
    assert.equal(
        tag,
        '<script type="application/json" id="__lume_state__">{"count":1}</script>'
    );
});

test('serializeState accepts a custom id and escapes it', () => {
    const tag = String(serializeState({}, { id: 'app"-state' }));
    assert.ok(tag.includes('id="app&quot;-state"'));
});

test('serializeState prevents </script> breakout', () => {
    const tag = String(serializeState({ evil: '</script><script>alert(1)</script>' }));
    assert.ok(!tag.includes('</script><script>'));
    assert.ok(tag.includes('\\u003c/script'));
    // Round-trips: the client gets the original value back
    const json = tag.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');
    assert.deepEqual(JSON.parse(json), { evil: '</script><script>alert(1)</script>' });
});

test('serializeState escapes U+2028/U+2029 line separators', () => {
    const tag = String(serializeState({ s: '  ' }));
    assert.ok(!tag.includes(' '));
    assert.ok(!tag.includes(' '));
    assert.ok(tag.includes('\\u2028\\u2029'));
});

test('serializeState handles undefined state', () => {
    assert.ok(String(serializeState(undefined)).includes('>null</script>'));
});

test('serializeState stringifies non-string IDs before attribute escaping', () => {
    for (const id of [['a" data-note="b'], raw('a" data-note="b')]) {
        assert.equal(String(serializeState({}, { id })),
            '<script type="application/json" id="a&quot; data-note=&quot;b">{}</script>');
    }
});

test('serializeState identifies missing JSON and preserves native JSON errors', () => {
    for (const state of [() => {}, Symbol(), { toJSON: () => undefined }]) {
        assert.throws(() => serializeState(state), { name: 'TypeError', message: /serializeState.*JSON/ });
    }
    assert.throws(() => serializeState(1n), TypeError);
    const circular = {};
    circular.self = circular;
    assert.throws(() => serializeState(circular), TypeError);
});

test('root HTML stays trusted while children escape even after awaiting', async () => {
    const markup = '<i>&amp;</i>';
    assert.equal(renderToString(markup), markup);
    assert.equal(await renderToString([() => markup, Promise.resolve([markup])]), markup.repeat(2));
    assert.equal(await renderToString(h('p', null, Promise.resolve(markup))),
        '<p>&lt;i&gt;&amp;amp;&lt;/i&gt;</p>');
});

test('renderArray preserves order, trusted HTML, sync output and single calls', async () => {
    const calls = [];
    let finish;
    const first = new Promise(resolve => { finish = resolve; });
    const result = renderArray([1, 2, 3], n => {
        calls.push(n);
        if (n === 1) return first;
        if (n === 2) return h('i', null, '<two>');
        return Promise.resolve('<br>');
    });
    assert.ok(result instanceof Promise);
    assert.deepEqual(calls, [1, 2, 3]);
    finish('<b>one</b>');
    assert.equal(await result, '<b>one</b><i>&lt;two&gt;</i><br>');
    assert.equal(renderArray([], async () => 'unused'), '');
    assert.equal(renderArray([1], () => '<i>'), '<i>');
});

test('renderDocument awaits all trusted slots without changing the shell', async () => {
    const head = h('title', null, 'a & b');
    const body = '<p>ok</p>';
    const scripts = serializeState({ ok: true });
    const lang = 'a"b';
    const sync = renderDocument({ head, body, scripts, lang });
    assert.equal(typeof sync, 'string');
    const doc = renderDocument({
        head: Promise.resolve(head),
        body: Promise.resolve(body),
        scripts: Promise.resolve(scripts),
        lang
    });
    assert.ok(doc instanceof Promise);
    assert.equal(await doc, sync);
});

test('async helpers propagate original rejections', async () => {
    const reason = new Error('unavailable');
    const fail = async () => { throw reason; };
    await assert.rejects(renderArray([1], fail), err => err === reason);
    for (const slot of ['head', 'body', 'scripts']) {
        await assert.rejects(renderDocument({ [slot]: fail() }), err => err === reason);
    }
});

test('renderArray converts throws after asynchronous work to rejections', async () => {
    const reason = new Error('later callback');
    const list = renderArray([1, 2], n => {
        if (n === 1) return Promise.resolve('a');
        throw reason;
    });
    await assert.rejects(list, err => err === reason);
    assert.throws(() => renderArray([1], () => { throw reason; }), err => err === reason);
});

test('direct renderArray observes supplied eager promises after a synchronous mapper or getter failure', async () => {
    const primary = Error('row failed');
    for (const failsAtGetter of [false, true]) {
        let reject, reads = 0, lazyReads = 0;
        const pending = new Promise((_, fail) => { reject = fail; });
        const nested = Promise.resolve([Promise.reject(Error('discarded nested row'))]);
        const items = ['first', 'broken', pending, nested];
        if (failsAtGetter) Object.defineProperty(items, 1, { get() { throw primary; } });
        Object.defineProperty(items, 4, { get() { reads++; return 'unused'; } });
        items[6] = { get then() { lazyReads++; throw Error('unused thenable'); } };
        const calls = [];
        assert.throws(() => renderArray(items, value => {
            calls.push(value);
            if (value === 'broken') throw primary;
            return value;
        }), error => error === primary);
        reject(Error('discarded eager row'));
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(calls, failsAtGetter ? ['first'] : ['first', 'broken']);
        assert.equal(reads, 0);
        assert.equal(lazyReads, 0);
    }
});

test('a flat failed root or direct renderArray observes each native promise only once', async () => {
    const primary = Error('primary');
    for (const root of [false, true]) {
        let reject, observations = 0;
        const pending = new Promise((_, fail) => { reject = fail; });
        // Count calls to the existing native promise observer without changing its result.
        Object.defineProperty(pending, 'constructor', { get() { observations++; return Promise; } });
        const fail = () => { throw primary; };
        assert.throws(() => root ? renderToString([fail, pending, pending])
            : renderArray(['broken', pending, pending], fail), error => error === primary);
        reject(Error('discarded'));
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(observations, 1);
    }
});

test('successful direct renderArray does not inspect promises or data discarded by its mapper', () => {
    let reads = 0;
    const pending = new Promise(() => {});
    Object.defineProperty(pending, 'constructor', { get() { reads++; return Promise; } });
    const opaque = { get then() { reads++; throw Error('not a rendered result'); } };
    assert.equal(renderArray([pending, opaque], () => '<li>fixed</li>'), '<li>fixed</li><li>fixed</li>');
    assert.equal(reads, 0);
});

test('a sync root error leaves no rejected siblings and does not invoke later components', async () => {
    const failure = new Error('render failed');
    let called = false;
    assert.throws(() => renderToString([
        () => { throw failure; },
        () => { called = true; },
        [Promise.resolve([Promise.reject(new Error('later'))])]
    ]), err => err === failure);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(called, false);
});

test('renderDocument customizes root and body with normal attribute rules', async () => {
    const attrs = { dir: 'rtl', 'data-theme': 'dark', LANG: 'ignored',
        'bad" attr': 'ignored', className: 'docs & more' };
    const bodyAttrs = { id: 'page', title: '"><i>no</i>', 'aria-busy': false,
        onLoad: () => {}, style: { '--accentColor': 'red' } };
    const options = { lang: 'ar', htmlAttrs: attrs, bodyAttrs, body: '<p>hello</p>' };
    const html = renderDocument(options);
    assert.match(html, /<html lang="ar" dir="rtl" data-theme="dark" class="docs &amp; more">/);
    assert.match(html, /<body id="page" title="&quot;&gt;&lt;i&gt;no&lt;\/i&gt;" aria-busy="false" style="--accentColor: red">/);
    assert.doesNotMatch(html, /ignored|onload|<i>no<\/i>/i);
    assert.equal(await renderDocument({ ...options, body: Promise.resolve(options.body) }), html);
    assert.equal(attrs.LANG, 'ignored');
    assert.equal(renderDocument({ htmlAttrs: {}, bodyAttrs: {} }), renderDocument());
    assert.match(renderDocument({ htmlAttrs: { lang: 'fr', LANG: 'ar' } }), /<html lang="en">/);
});

test('document slots compose nested trusted HTML arrays without separators', async () => {
    const title = h('title', null, '<project>');
    const meta = h('meta', { name: 'description', content: '"unsafe"' });
    const body = h('main', null, '<body>');
    const footer = h('footer', null, 'done');
    const expected = renderDocument({ head: String(title) + String(meta),
        body: String(body) + String(footer), scripts: '<!--end-->' });
    const sync = renderDocument({ head: [title, [meta]], body: [body, [], footer],
        scripts: ['<!--end-->'] });
    assert.equal(sync, expected);
    const asyncDoc = renderDocument({
        head: [Promise.resolve(title), [Promise.resolve([meta])]],
        body: Promise.resolve([body, Promise.resolve(footer)]),
        scripts: [[Promise.resolve('<!--end-->')]]
    });
    assert.ok(asyncDoc instanceof Promise);
    assert.equal(await asyncDoc, expected);
});

test('document composition observes later rejected slots and preserves original failure', async () => {
    const reason = new Error('first');
    const later = new Error('second');
    await assert.rejects(renderDocument({ head: [Promise.reject(reason)],
        body: Promise.resolve([Promise.reject(later)]) }), err => err === reason);
    const badMarkup = { toString() { throw reason; } };
    assert.throws(() => renderDocument({ head: [Promise.reject(later)], body: badMarkup,
        scripts: [Promise.resolve([Promise.reject(later)])] }), err => err === reason);
    await new Promise(resolve => setImmediate(resolve));
});

test('a failed document slot does not invoke unused thenable getters', async () => {
    const failure = new Error('original');
    let reads = 0;
    const first = { get then() { throw failure; } };
    const skipped = { get then() { reads++; throw new Error('unexpected'); } };
    assert.throws(() => renderDocument({ head: [first, skipped,
        Promise.reject(new Error('unused'))] }), err => err === failure);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(reads, 0);
});

test('a failing array getter after async work rejects without orphaning eager siblings', async () => {
    const failure = new Error('could not read metadata');
    let reads = 0;
    const slots = [Promise.reject(new Error('first')), , , Promise.reject(new Error('last'))];
    Object.defineProperty(slots, 1, { get() {
        reads++;
        return Promise.reject(new Error('already read'));
    } });
    Object.defineProperty(slots, 2, { get() { throw failure; } });
    Object.defineProperty(slots, 4, { get() { reads++; return 'unreachable'; } });

    await assert.rejects(renderDocument({ head: [slots] }), err => err === failure);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(reads, 1);
});

test('document viewport overrides or omits only the generated tag', async () => {
    const defaultViewport = 'width=device-width, initial-scale=1.0';
    const tag = `\n    <meta name="viewport" content="${defaultViewport}">`;
    const baseline = renderDocument();
    assert.ok(baseline.includes(tag));
    assert.equal(renderDocument({ viewport: undefined }), baseline);
    assert.equal(renderDocument({ viewport: defaultViewport }), baseline);
    assert.equal(renderDocument({ viewport: false }), baseline.replace(tag, ''));
    assert.equal(renderDocument({ viewport: '' }), baseline.replace(defaultViewport, ''));
    const viewport = `${defaultViewport}, viewport-fit=cover`;
    assert.equal(renderDocument({ viewport }), baseline.replace(defaultViewport, viewport));
    const head = h('meta', { name: 'viewport', content: viewport });
    const options = { viewport: false, head, body: '<main>ok</main>', scripts: '<!-- end -->' };
    const sync = renderDocument(options);
    assert.equal(sync.match(/name="viewport"/g).length, 1);
    assert.equal(await renderDocument({ ...options, head: [Promise.resolve(head)], body: Promise.resolve(options.body) }), sync);
    const failure = new Error('body failed');
    await assert.rejects(renderDocument({ viewport, body: Promise.reject(failure) }), error => error === failure);
    const hostile = '\"><script>bad</script>&\'\n\u0000';
    const escaped = renderDocument({ viewport: hostile });
    assert.ok(escaped.includes('content="&quot;&gt;&lt;script&gt;bad&lt;/script&gt;&amp;&#039;\n\u0000"'));
    assert.equal(renderDocument({ viewport: raw(hostile) }), escaped);
});

test('root and document slot async cycles reject while independent shared arrays retain order', async () => {
    const shared = Object.freeze([raw('<b>fixed</b>'), [Promise.resolve(raw('<i>ok</i>'))]]);
    const pending = Promise.resolve(shared);
    assert.equal(await renderToString([shared, pending, () => pending, pending]),
        '<b>fixed</b><i>ok</i>'.repeat(4));
    const cycle = [];
    const promise = Promise.resolve(cycle);
    cycle.push(() => promise);
    await assert.rejects(renderToString(cycle), /Cyclic asynchronous render array/);
    await assert.rejects(renderDocument({ body: promise }), /Cyclic asynchronous render array/);
});
