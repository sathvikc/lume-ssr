import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jsx, jsxs, Fragment } from '../src/jsx-runtime.js';
import { jsxDEV } from '../src/jsx-dev-runtime.js';
import * as runtime from '../src/index.js';

const html = (el) => String(el);

test('jsx renders an element with no children', () => {
    assert.equal(html(jsx('div', { class: 'x' })), '<div class="x"></div>');
});

test('jsx renders a single child (automatic transform shape)', () => {
    assert.equal(html(jsx('p', { children: 'hi' })), '<p>hi</p>');
});

test('jsxs renders multiple children (automatic transform shape)', () => {
    assert.equal(
        html(jsxs('ul', { children: [jsx('li', { children: 'a' }), jsx('li', { children: 'b' })] })),
        '<ul><li>a</li><li>b</li></ul>'
    );
});

test('jsx escapes string children', () => {
    assert.equal(html(jsx('p', { children: '<x>' })), '<p>&lt;x&gt;</p>');
});

test('jsx supports function components', () => {
    const Item = ({ label }) => jsx('li', { children: label });
    assert.equal(html(jsx(Item, { label: 'x' })), '<li>x</li>');
});

test('jsx supports Fragment', () => {
    assert.equal(
        html(jsx(Fragment, { children: [jsx('b', { children: 'a' }), 'c'] })),
        '<b>a</b>c'
    );
});

test('jsxDEV matches jsx output', () => {
    assert.equal(
        html(jsxDEV('p', { children: 'hi' }, undefined, false, undefined, undefined)),
        html(jsx('p', { children: 'hi' }))
    );
});

test('automatic JSX renders large lists without spreading them into function arguments', async () => {
    const children = Array(150000).fill('x');
    children[children.length - 1] = '<end>';
    const expected = 'x'.repeat(children.length - 1) + '&lt;end&gt;';
    assert.equal(html(jsx('p', { children })), '<p>' + expected + '</p>');
    assert.equal(html(jsxDEV(Fragment, { children })), expected);
    const failure = new Error('last item');
    children[children.length - 1] = Promise.reject(failure);
    await assert.rejects(jsxs('p', { children }), error => error === failure);
});

test('automatic JSX fallback after a spread keeps child semantics and omits key', async () => {
    const { createElement } = runtime;
    const props = Object.freeze({ title: 'a"&', children: '<from props>', key: 'row' });
    assert.equal(html(createElement('p', props)), '<p title="a&quot;&amp;">&lt;from props&gt;</p>');
    const Row = ({ children, ...attrs }) => {
        assert.deepEqual(attrs, { title: 'a"&' });
        return jsx('li', { ...attrs, children });
    };
    const result = createElement(Row, props, jsx('i', { children: 'early' }), Promise.resolve('<late>'));
    assert.equal(html(await result), '<li title="a&quot;&amp;"><i>early</i>&lt;late&gt;</li>');
    assert.throws(() => createElement('invalid tag', props), /Invalid tag name/);
    assert.equal(createElement(() => 'plain', null), 'plain');
});
