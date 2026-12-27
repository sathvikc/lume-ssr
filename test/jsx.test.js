import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { h, Fragment, SafeString, renderToString, renderChildren, use } from '../src/index.js';

const html = (el) => String(el);

test('renders a basic element', () => {
    assert.equal(html(h('div', null, 'hello')), '<div>hello</div>');
});

test('renders nested elements', () => {
    assert.equal(
        html(h('ul', null, h('li', null, 'a'), h('li', null, 'b'))),
        '<ul><li>a</li><li>b</li></ul>'
    );
});

test('escapes text children', () => {
    assert.equal(
        html(h('p', null, '<script>alert(1)</script>')),
        '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>'
    );
});

test('does not escape SafeString children', () => {
    assert.equal(
        html(h('div', null, new SafeString('<b>bold</b>'))),
        '<div><b>bold</b></div>'
    );
});

test('renders number children', () => {
    assert.equal(html(h('p', null, 42)), '<p>42</p>');
});

test('filters null, undefined and boolean children', () => {
    assert.equal(
        html(h('div', null, null, undefined, false, true, 'x')),
        '<div>x</div>'
    );
});

test('flattens nested child arrays (e.g. items.map)', () => {
    assert.equal(
        html(h('ul', null, ['a', 'b'].map(x => h('li', null, x)))),
        '<ul><li>a</li><li>b</li></ul>'
    );
});

test('preserves tag name case for SVG elements', () => {
    assert.equal(
        html(h('feGaussianBlur', { stdDeviation: 5 })),
        '<feGaussianBlur stdDeviation="5"></feGaussianBlur>'
    );
});

test('renders custom elements', () => {
    assert.equal(html(h('my-widget', null, 'x')), '<my-widget>x</my-widget>');
});

test('throws on invalid tag names', () => {
    assert.throws(() => h('div onclick=alert(1)', null), /Invalid tag name/);
});

test('renders void elements without children', () => {
    assert.equal(html(h('img', { src: 'x.png', alt: '' })), '<img src="x.png" alt="" />');
    assert.equal(html(h('br', null)), '<br />');
});

test('calls function components with props and children', () => {
    const Card = ({ title, children }) => h('div', { class: 'card' }, h('h2', null, title), children);
    assert.equal(
        html(h(Card, { title: 'Hi' }, h('p', null, 'body'))),
        '<div class="card"><h2>Hi</h2><p>body</p></div>'
    );
});

test('classic JSX uses own children props only when positional children are absent', async () => {
    const props = Object.freeze({ children: ['<tag>', [false, null, 0, Promise.resolve('&')]] });
    const List = ({ children }) => {
        assert.equal(children.length, 3);
        return h('ul', null, children);
    };
    assert.equal(html(await h(List, props)), '<ul>&lt;tag&gt;0&amp;</ul>');
    assert.equal(html(await h('p', props)), '<p>&lt;tag&gt;0&amp;</p>');
    assert.equal(html(h('p', props, 'override')), '<p>override</p>');
    assert.equal(html(h('p', props, undefined)), '<p></p>');
    assert.equal(html(h('p', Object.create(props))), '<p></p>');
    assert.equal(html(h('br', { children: Promise.reject(new Error('unused')) })), '<br />');
});

test('a children prop is consumed once and overridden eager promises are observed', async () => {
    let reads = 0;
    const props = { get children() { reads++; return '&'; } };
    assert.equal(html(h(Fragment, props)), '&amp;');
    assert.equal(reads, 1);
    const ignored = { children: [Promise.reject(new Error('overridden'))] };
    assert.equal(html(h('p', ignored, 'only')), '<p>only</p>');
    await new Promise(resolve => setTimeout(resolve, 0));
});

test('dangerouslySetInnerHTML injects raw html', () => {
    assert.equal(
        html(h('div', { dangerouslySetInnerHTML: { __html: '<b>raw</b>' } })),
        '<div><b>raw</b></div>'
    );
});

test('Fragment renders children without a wrapper', () => {
    assert.equal(
        html(h(Fragment, null, h('p', null, 'a'), h('p', null, 'b'))),
        '<p>a</p><p>b</p>'
    );
});

test('Fragment escapes text children', () => {
    assert.equal(html(h(Fragment, null, '<x>')), '&lt;x&gt;');
});

test('Fragment handles a single child', () => {
    assert.equal(html(h(Fragment, null, 'only')), 'only');
});

test('Fragment with no children renders empty string', () => {
    assert.equal(html(Fragment({})), '');
    assert.equal(html(Fragment()), '');
});

test('async component resolves inside an element', async () => {
    const Late = async () => h('span', null, 'late');
    const out = await renderToString(h('div', null, h(Late, null)));
    assert.equal(out, '<div><span>late</span></div>');
});

test('async component resolves inside a Fragment', async () => {
    const Late = async () => h('span', null, 'late');
    const out = await renderToString(h(Fragment, null, h('b', null, 'now'), h(Late, null)));
    assert.equal(out, '<b>now</b><span>late</span>');
});

test('async children escape resolved strings', async () => {
    const Evil = async () => '<script>';
    const out = await renderToString(h('div', null, h(Evil, null)));
    assert.equal(out, '<div>&lt;script&gt;</div>');
});

test('deeply nested async components bubble up', async () => {
    const Inner = async () => h('i', null, 'deep');
    const Outer = () => h('section', null, h('div', null, h(Inner, null)));
    const out = await renderToString(h(Outer, null));
    assert.equal(out, '<section><div><i>deep</i></div></section>');
});

test('promises can reveal nested arrays of async children at any depth', async () => {
    const late = Promise.resolve(['<x>', [Promise.resolve([0, null, false, h('i'), Promise.resolve('&')])]]);
    const children = ['start', [late], 'end'];
    const expected = 'start&lt;x&gt;0<i></i>&amp;end';
    assert.equal(await renderChildren(children), expected);
    assert.equal(await renderToString(Fragment({ children })), expected);
    assert.equal(await renderToString(h('p', null, children)), `<p>${expected}</p>`);
    assert.equal(renderChildren([['<', [false, 0]]]), '&lt;0');
});

test('a nested rejection propagates without waiting for an earlier sibling', async () => {
    const pending = new Promise(() => {});
    const reason = new Error('failed');
    const nested = Promise.resolve([Promise.reject(reason)]);
    await assert.rejects(renderChildren([pending, nested]), err => err === reason);
});

test('thenable children and roots preserve their respective text contracts', async () => {
    const child = { then(resolve) { resolve('<i>'); } };
    assert.equal(await renderToString(h('p', null, child)), '<p>&lt;i&gt;</p>');
    assert.equal(await renderToString(child), '<i>');
});

test('void elements and explicit raw markup keep their output without orphaned child rejections', async () => {
    const ignored = () => [Promise.resolve([Promise.reject(new Error('ignored'))])];
    const unread = new Promise(() => {});
    assert.equal(String(h('img', { alt: 'demo' }, ignored(), unread)), '<img alt="demo" />');
    assert.equal(String(h('div', { dangerouslySetInnerHTML: { __html: '<b>trusted</b>' } }, ignored(), unread)),
        '<div><b>trusted</b></div>');
    await new Promise(resolve => setTimeout(resolve, 0));
});

test('synchronous h errors keep the original error and observe unused eager children', async () => {
    const ignored = () => Promise.resolve([Promise.reject(new Error('ignored'))]);
    assert.throws(() => h('div!', null, ignored()), /Invalid tag name/);
    const reason = new Error('component failed');
    assert.throws(() => h(() => { throw reason; }, null, ignored()), error => error === reason);
    const bad = { get then() { throw new Error('ignored getter'); } };
    assert.throws(() => h('div!', null, bad, ignored()), /Invalid tag name/);
    await new Promise(resolve => setTimeout(resolve, 0));
});

test('direct renderChildren observes later siblings when child conversion throws', async () => {
    const reason = new Error('conversion failed');
    const value = { toString() { throw reason; } };
    assert.throws(() => renderChildren([value, Promise.reject(new Error('ignored'))]),
        error => error === reason);
    await new Promise(resolve => setTimeout(resolve, 0));
});


test('discarding children does not start lazy thenables or access nested array getters', async () => {
    let accessed = 0;
    const lazy = { get then() { accessed++; return resolve => resolve('late'); } };
    const nested = [];
    Object.defineProperty(nested, 0, { get() { accessed++; return 'late'; } });
    assert.equal(String(h('img', { alt: 'demo' }, lazy, nested)), '<img alt="demo" />');
    assert.equal(String(h('p', { dangerouslySetInnerHTML: { __html: '<b>trusted</b>' } }, lazy, nested)), '<p><b>trusted</b></p>');
    assert.throws(() => h('invalid!', null, lazy, nested), /Invalid tag name/);
    const reason = new Error('conversion failed');
    const bad = [{ toString() { throw reason; } }, lazy, nested];
    assert.throws(() => renderChildren(bad), error => error === reason);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(accessed, 0);
});

test('discarded native promises include foreign realms and ordinary subclasses, not then overrides', async () => {
    let accessed = 0;
    class NativeSubclass extends Promise {
        get then() { accessed++; throw new Error('overridden then'); }
    }
    const crossRealm = runInNewContext('Promise.reject(new Error("ignored cross-realm"))');
    const subclass = NativeSubclass.reject(new Error('ignored subclass'));
    const nested = [Promise.resolve([crossRealm, subclass])];
    assert.equal(String(h('br', null, nested)), '<br />');
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(accessed, 0);
});

test('discarded cyclic arrays and repeated promises do not cause an endless observation loop', async () => {
    const cycle = [];
    cycle.push(cycle);
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    resolve([promise, Promise.reject(new Error('ignored'))]);
    assert.equal(String(h('br', null, cycle, promise, promise)), '<br />');
    await new Promise(done => setTimeout(done, 0));
});

test('ordinary preformatted HTML children keep their first newline through parsing', async () => {
    for (const tag of ['textarea', 'pre', 'listing', 'TEXTAREA']) {
        for (const text of ['\nfirst', '\n\nfirst', '\r\nfirst', '\rfirst']) {
            const expected = '<' + tag + '>\n' + text + '</' + tag + '>';
            const sync = h(tag, null, text);
            assert.ok(sync instanceof SafeString);
            assert.equal(html(sync), expected);
            assert.equal(html(h(tag, null, [null, h(Fragment, null, text)])), expected);
            assert.equal(await renderToString(h(tag, null, [false, Promise.resolve(text)])), expected);
        }
        assert.equal(html(h(tag, null, '')), '<' + tag + '></' + tag + '>');
        assert.equal(html(h(tag, null, 'first\nsecond')), '<' + tag + '>first\nsecond</' + tag + '>');
        assert.equal(html(h(tag, null, '\n<text>')), '<' + tag + '>\n\n&lt;text&gt;</' + tag + '>');
    }
    assert.equal(html(h('div', null, '\ntext')), '<div>\ntext</div>');
});

test('explicit trusted markup retains byte-level control of preformatted content', () => {
    assert.equal(html(h('textarea', { dangerouslySetInnerHTML: { __html: '\ntrusted' } })),
        '<textarea>\ntrusted</textarea>');
    assert.equal(html(new SafeString('<pre>\ntrusted</pre>')), '<pre>\ntrusted</pre>');
});

test('script/style children are still escaped by default, not interpreted as trusted code', () => {
    const text = '"<marker>&';
    assert.equal(html(h('script', null, text)), '<script>&quot;&lt;marker&gt;&amp;</script>');
    assert.equal(html(h('style', null, text)), '<style>&quot;&lt;marker&gt;&amp;</style>');
});

test('renders lowercase hyphenated custom names with ASCII underscore and dot', async () => {
    for (const name of ['inventory-card_v2', 'inventory-card.v2', 'stock.v2-card', 'stock_v2-card']) {
        const props = { 'data-note': '"><img>' };
        const expected = `<${name} data-note="&quot;&gt;&lt;img&gt;">&lt;data&gt;</${name}>`;
        assert.equal(html(h(name, props, '<data>')), expected);
        assert.equal(await renderToString(h(name, props, Promise.resolve('<data>'))), expected);
        const stop = use({ name: 'custom-name-test', element: () => ({ tag: name }) });
        try { assert.equal(html(h('div', props, '<data>')), expected); }
        finally { stop(); }
    }
    // Verify every ASCII code point in the new branch, not just a few delimiters.
    for (let i = 0; i < 128; i++) {
        const name = 'x-card_' + String.fromCharCode(i);
        if (/^[a-z0-9._-]$/.test(String.fromCharCode(i))) {
            assert.equal(html(h(name, null)), `<${name}></${name}>`);
        } else {
            assert.throws(() => h(name, null), /Invalid tag name/);
        }
    }
    assert.throws(() => h('x-card-' + 'a-'.repeat(50000) + '<', null), /Invalid tag name/);
    const unsupported = [
        'input.foo', 'input_foo', 'X-card.v2', 'x-card.V2', 'x-card>',
        'x-card<', 'x-card/', 'x-card\n', 'x-card\r', 'x-card\t', 'x-card\0',
        'x-card"', "x-card'", 'x-card=', 'x-card:foo', 'x-card!',
        'x-card\u00a0part', 'x-card\u2028part', 'x-card\ud800'
    ];
    for (const name of unsupported) {
        assert.throws(() => h(name, null), /Invalid tag name/);
        const stop = use({ name: 'custom-name-test', element: () => ({ tag: name }) });
        try { assert.throws(() => h('div', null), /Invalid tag name/); }
        finally { stop(); }
    }
});

test('async child arrays reject repeated active resolution but render shared sibling DAGs', async () => {
    const shared = Object.freeze(['<data>', Object.freeze([Promise.resolve('&')])]);
    const promise = Promise.resolve(shared);
    const reused = { then(resolve) { resolve(shared); } };
    assert.equal(await renderToString(h('p', null, shared, promise, [promise, reused, reused])),
        '<p>' + '&lt;data&gt;&amp;'.repeat(5) + '</p>');
    let deep = 'leaf';
    for (let i = 0; i < 256; ++i) deep = [deep];
    assert.equal(String(h('p', null, deep)), '<p>leaf</p>');
    let asynchronous = 'leaf';
    for (let i = 0; i < 128; ++i) asynchronous = Promise.resolve([asynchronous]);
    assert.equal(await renderChildren([asynchronous]), 'leaf');
    for (const render of [value => renderChildren(value), value => h('p', null, value),
        value => Fragment({ children: value })]) {
        const a = [], b = [];
        let rejectLate;
        const late = new Promise((_, reject) => { rejectLate = reject; });
        a.push(Promise.resolve(b)); b.push(Promise.resolve(a), late);
        await assert.rejects(render(a), { name: 'TypeError', message: 'Cyclic asynchronous render array' });
        rejectLate(Error('discarded eager sibling'));
        await new Promise(resolve => setImmediate(resolve));
    }
});

test('a native promise can legally resolve to an array containing that promise', async () => {
    const array = [];
    const promise = Promise.resolve(array);
    array.push(promise);
    assert.equal(await promise, array);
    let resolve;
    const self = new Promise(done => { resolve = done; });
    resolve(self);
    await assert.rejects(self, TypeError); // direct native self-resolution differs
    await assert.rejects(renderChildren([promise]), /Cyclic asynchronous render array/);
});
