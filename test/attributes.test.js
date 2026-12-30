import { test } from 'node:test';
import assert from 'node:assert/strict';
import { h, formatAttributes, formatStyle, escapeHtml, SafeString } from '../src/index.js';

const html = (el) => String(el);

test('escapes attribute values', () => {
    assert.equal(
        html(h('div', { title: '"><script>' })),
        '<div title="&quot;&gt;&lt;script&gt;"></div>'
    );
});

test('drops attribute names that could break out of the tag', () => {
    assert.equal(
        html(h('div', { 'x onmouseover=alert(1) y': 'v' })),
        '<div></div>'
    );
    assert.equal(html(h('div', { '"><script>': 'v' })), '<div></div>');
});

test('drops attribute names containing >, / or =', () => {
    // Each of these characters can end an attribute or the tag in the HTML tokenizer.
    for (const name of ['a>', 'a/b', 'a=b', '>', '/', '=', 'a>b=c']) {
        assert.equal(html(h('div', { [name]: 'v' })), '<div></div>', name);
        assert.equal(formatAttributes({ [name]: true }), '', name);
    }
    assert.equal(html(h('div', { 'a>': 'v', title: 'kept' })), '<div title="kept"></div>');
});

test('allows namespaced and dotted attribute names', () => {
    assert.equal(
        html(h('use', { 'xlink:href': '#icon' })),
        '<use xlink:href="#icon"></use>'
    );
});

test('allows Alpine/Vue shorthand attribute names', () => {
    assert.equal(
        html(h('button', { '@click': 'count++' })),
        '<button @click="count++"></button>'
    );
    assert.equal(html(h('div', { ':class': 'open' })), '<div :class="open"></div>');
    assert.equal(
        html(h('form', { 'x-on:submit.prevent': 'save()' })),
        '<form x-on:submit.prevent="save()"></form>'
    );
});

test('className maps to class', () => {
    assert.equal(html(h('div', { className: 'a b' })), '<div class="a b"></div>');
});

test('htmlFor maps to for', () => {
    assert.equal(html(h('label', { htmlFor: 'x' })), '<label for="x"></label>');
});

test('boolean attributes render as shorthand', () => {
    assert.equal(html(h('input', { disabled: true })), '<input disabled />');
    assert.equal(html(h('input', { disabled: false })), '<input />');
});

test('aria boolean attributes render explicit true/false', () => {
    assert.equal(html(h('div', { 'aria-hidden': true })), '<div aria-hidden="true"></div>');
    assert.equal(html(h('div', { 'aria-expanded': false })), '<div aria-expanded="false"></div>');
});

test('enumerated attributes render explicit true/false', () => {
    assert.equal(html(h('div', { draggable: true })), '<div draggable="true"></div>');
    assert.equal(html(h('div', { spellcheck: false })), '<div spellcheck="false"></div>');
    assert.equal(html(h('div', { contenteditable: true })), '<div contenteditable="true"></div>');
});

test('writing suggestions preserve an explicit opt-out and native string values', () => {
    assert.equal(html(h('textarea', { writingsuggestions: false })), '<textarea writingsuggestions="false"></textarea>');
    assert.equal(html(h('div', { WritingSuggestions: true })), '<div WritingSuggestions="true"></div>');
    assert.equal(html(h('div', { writingsuggestions: 'false' })), '<div writingsuggestions="false"></div>');
    assert.equal(html(h('div', { writingsuggestions: null })), '<div></div>');
    assert.equal(html(h('div', { writingsuggestions: undefined })), '<div></div>');
});

test('boolean translate and autocorrect reflect their HTML keywords', () => {
    assert.equal(html(h('code', { translate: false }, 'npm install lume-ssr')),
        '<code translate="no">npm install lume-ssr</code>');
    assert.equal(html(h('input', { autocorrect: false })), '<input autocorrect="off" />');
    assert.equal(html(h('code', { TRANSLATE: true })), '<code TRANSLATE="yes"></code>');
    assert.equal(html(h('textarea', { AutoCorrect: true })), '<textarea AutoCorrect="on"></textarea>');
    assert.equal(html(h('form', { autocorrect: 'off', translate: 'no' })),
        '<form autocorrect="off" translate="no"></form>');
    assert.equal(html(h('input', { translate: null, autocorrect: undefined, disabled: true })),
        '<input disabled />');
});

test('preserves attribute name case (SVG viewBox)', () => {
    assert.equal(
        html(h('svg', { viewBox: '0 0 10 10' })),
        '<svg viewBox="0 0 10 10"></svg>'
    );
});

test('style objects render kebab-case CSS', () => {
    assert.equal(
        html(h('div', { style: { backgroundColor: 'red', fontSize: '12px' } })),
        '<div style="background-color: red; font-size: 12px"></div>'
    );
});

test('style strings render as-is (escaped)', () => {
    assert.equal(html(h('div', { style: 'color: red' })), '<div style="color: red"></div>');
});

test('event handler functions are dropped, strings kept', () => {
    assert.equal(html(h('button', { onclick: () => {} })), '<button></button>');
    assert.equal(
        html(h('button', { onClick: 'doThing()' })),
        '<button onclick="doThing()"></button>'
    );
});

test('null and undefined attribute values are omitted', () => {
    assert.equal(html(h('div', { id: null, title: undefined })), '<div></div>');
});

test('children, key and ref props are not rendered as attributes', () => {
    assert.equal(html(h('li', { key: 'k', ref: 'r' }, 'x')), '<li>x</li>');
});

test('formatStyle handles non-objects', () => {
    assert.equal(formatStyle(null), '');
    assert.equal(formatStyle('x'), '');
});

test('formatAttributes handles empty props', () => {
    assert.equal(formatAttributes(null), '');
    assert.equal(formatAttributes({}), '');
});

test('escapeHtml escapes all dangerous characters', () => {
    assert.equal(escapeHtml(`&<>"'`), '&amp;&lt;&gt;&quot;&#039;');
});

test('escapeHtml preserves the same entities at sparse and dense scan boundaries', () => {
    const reference = str => str.replace(/&/g, '&amp;')
        .replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    const fixtures = [];
    for (const n of [0, 1, 31, 32, 63, 64, 127, 254, 255, 256, 257, 511, 1024, 4096]) {
        const clean = 'x'.repeat(n);
        fixtures.push(clean, clean + '<', '"' + clean,
            clean + '&<>\"\'' + clean, clean + '.'.repeat(63) + '&'.repeat(8),
            '&<>\"\''.repeat(n) + clean);
    }
    // Every UTF-16 code unit, including isolated surrogates, is preserved except the five entities.
    for (let i = 0; i < 65536; i += 256) {
        fixtures.push('prefix<&' + String.fromCharCode(...Array.from({ length: 256 }, (_, k) => i + k)) + 'suffix">');
    }
    // Repeated sparse and dense transitions also exercise the regex's lastIndex reset.
    let seed = 0x13579bdf;
    const next = () => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed; };
    const alphabet = ['&', '<', '>', '"', "'", ' ', '\n', 'é', '🌲', '\ud800', '\udfff', '文'];
    for (let i = 0; i < 200; i++) {
        let str = '';
        const n = 200 + next() % 1200;
        for (let k = 0; k < n; k++) {
            const a = next() >>> 16;
            str += a % (1 + i % 50) ? 'x' : alphabet[a % alphabet.length];
        }
        fixtures.push(str);
    }
    for (const str of fixtures) {
        const expected = reference(str);
        assert.equal(escapeHtml(str), expected);
        assert.equal(escapeHtml('&'), '&amp;');
        assert.equal(escapeHtml(str), expected);
    }
});

test('long sparse and mixed values remain escaped in text, attributes and style', () => {
    const prefix = 'Long plain text 🌲 '.repeat(70);
    const value = prefix + '"<&>' + "'&".repeat(400);
    const expected = value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    assert.equal(html(h('p', { title: value }, value)), `<p title="${expected}">${expected}</p>`);
    assert.equal(formatStyle({ '--custom': value }), `--custom: ${expected}`);
});

test('escapeHtml passes SafeString through unescaped', () => {
    assert.equal(escapeHtml(new SafeString('<b>')), '<b>');
});

test('escapeHtml returns non-strings unchanged', () => {
    assert.equal(escapeHtml(42), 42);
});

test('style keys and values stay inside the quoted attribute', () => {
    const style = { 'x" data-note="a&<b>': '"&', color: 'red' };
    const css = 'x&quot; data-note=&quot;a&amp;&lt;b&gt;: &quot;&amp;; color: red';
    assert.equal(formatStyle(style), css);
    assert.equal(html(h('i', { style })), `<i style="${css}"></i>`);
});

test('style objects preserve case-sensitive custom properties and still escape names', () => {
    const style = { '--accentColor': 'red', color: 'var(--accentColor)', fontSize: '12px' };
    const css = '--accentColor: red; color: var(--accentColor); font-size: 12px';
    assert.equal(formatStyle(style), css);
    assert.equal(html(h('p', { style }, 'sample')), '<p style="' + css + '">sample</p>');
    assert.equal(formatStyle({ '--Key" data-note="a&<b>': '"&' }),
        '--Key&quot; data-note=&quot;a&amp;&lt;b&gt;: &quot;&amp;');
});

test('HTML event prefixes are case-insensitive; only trusted strings render', () => {
    const privateHandler = () => 'server-only inert marker';
    for (const name of ['onclick', 'onClick', 'OnClick', 'ONCLICK', 'oNClick']) {
        for (const value of [privateHandler, true, false, 42, { toString: () => 'inert' }, null]) {
            assert.equal(html(h('button', { [name]: value })), '<button></button>');
        }
        assert.equal(html(h('button', { [name]: 'return "inert & text"' })),
            '<button onclick="return &quot;inert &amp; text&quot;"></button>');
    }
});

test('mixed-case HTML ARIA and enumerated booleans keep explicit values without changing other names', () => {
    assert.equal(html(h('div', {
        'Aria-hidden': false, 'ARIA-EXPANDED': true, SPELLCHECK: false,
        Draggable: true, CONTENTEDITABLE: false, Hidden: true
    })), '<div Aria-hidden="false" ARIA-EXPANDED="true" SPELLCHECK="false" Draggable="true" CONTENTEDITABLE="false" Hidden></div>');
    assert.equal(html(h('svg', { viewBox: '0 0 1 1' },
        h('feGaussianBlur', { stdDeviation: 2 }))),
        '<svg viewBox="0 0 1 1"><feGaussianBlur stdDeviation="2"></feGaussianBlur></svg>');
});

test('style objects serialize both WebKit CSSOM spellings with the leading dash', () => {
    assert.equal(formatStyle({ WebkitLineClamp: 2, webkitBoxOrient: 'vertical' }),
        '-webkit-line-clamp: 2; -webkit-box-orient: vertical');
    assert.equal(formatStyle({ '-webkit-line-clamp': 3, '--WebkitColor': 'red', webkit: 'x' }),
        '-webkit-line-clamp: 3; --WebkitColor: red; webkit: x');
    assert.equal(formatStyle({ 'WebkitFoo"': '"&' }), '-webkit-foo&quot;: &quot;&amp;');
});

test('style objects serialize the explicit cssFloat CSSOM alias as float', () => {
    assert.equal(formatStyle({ cssFloat: 'right', float: 'left' }), 'float: right; float: left');
    assert.equal(formatStyle({ float: 'right', cssFloat: 'left' }), 'float: right; float: left');
    assert.equal(html(h('div', { style: { cssFloat: 'right', marginTop: 0 } })),
        '<div style="float: right; margin-top: 0"></div>');
    assert.equal(formatStyle({ '--cssFloat': 'left', cssfloat: 'right', cssFloatOther: 'left' }),
        '--cssFloat: left; cssfloat: right; css-float-other: left');
    assert.equal(formatStyle({ cssFloat: '"&' }), 'float: &quot;&amp;');
    assert.equal(html(h('div', { style: 'cssFloat: right' })), '<div style="cssFloat: right"></div>');
});
