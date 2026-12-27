import { test } from 'node:test';
import assert from 'node:assert/strict';
import { h, enableA11yWarnings, disableA11yWarnings, use } from '../src/index.js';

function captureWarnings(fn) {
    const warnings = [];
    enableA11yWarnings(msg => warnings.push(msg));
    try {
        fn();
    } finally {
        disableA11yWarnings();
    }
    return warnings;
}

test('warns on img without alt', () => {
    const warnings = captureWarnings(() => h('img', { src: 'x.png' }));
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /alt/);
});

test('does not warn on img with alt (including empty)', () => {
    const warnings = captureWarnings(() => {
        h('img', { src: 'x.png', alt: '' });
        h('img', { src: 'y.png', alt: 'A cat' });
    });
    assert.deepEqual(warnings, []);
});

test('warns on iframe without title', () => {
    const warnings = captureWarnings(() => h('iframe', { src: 'x.html' }));
    assert.match(warnings[0], /title/);
});

test('warns on html without lang', () => {
    const warnings = captureWarnings(() => h('html', null, h('body', null)));
    assert.match(warnings[0], /lang/);
});

test('warns on anchor without href', () => {
    const warnings = captureWarnings(() => h('a', { onClick: 'go()' }, 'click'));
    assert.ok(warnings.some(w => /href/.test(w)));
});

test('warns on positive tabindex', () => {
    const warnings = captureWarnings(() => h('div', { tabindex: 5 }));
    assert.match(warnings[0], /tabindex/);
});

test('allows tabindex 0 and -1', () => {
    const warnings = captureWarnings(() => {
        h('div', { tabindex: 0 });
        h('div', { tabindex: -1 });
    });
    assert.deepEqual(warnings, []);
});

test('warns on click handlers on non-interactive elements', () => {
    const warnings = captureWarnings(() => h('div', { onclick: 'go()' }));
    assert.match(warnings[0], /button/);
});

test('no warnings and no cost when disabled', () => {
    const warnings = [];
    enableA11yWarnings(msg => warnings.push(msg));
    disableA11yWarnings();
    h('img', { src: 'x.png' });
    assert.deepEqual(warnings, []);
});

test('missing alt, title and href diagnostics follow emitted attribute presence', () => {
    for (const [tag, attr] of [['img', 'alt'], ['iframe', 'title'], ['a', 'href']]) {
        for (const props of [{}, { [attr]: undefined }, { [attr]: null }, { [attr]: false },
            Object.create({ [attr]: 'inherited' }), Object.defineProperty({}, attr, { value: 'hidden' })]) {
            const warnings = captureWarnings(() => h(tag, props));
            assert.equal(warnings.length, 1, tag + ' ' + attr);
            assert.match(warnings[0], new RegExp(attr));
            assert.doesNotMatch(String(h(tag, props)), new RegExp(' ' + attr + '(?:=|[ >])', 'i'));
        }
        for (const props of [{ [attr]: '' }, { [attr]: 'present' }, { [attr]: true },
            { [attr.toUpperCase()]: 'present' }, { [attr]: false, [attr.toUpperCase()]: 'present' }]) {
            assert.deepEqual(captureWarnings(() => h(tag, props)), []);
            assert.match(String(h(tag, props)), new RegExp(' ' + attr + '(?:=|[ >])', 'i'));
        }
        assert.equal(captureWarnings(() => h(tag.toUpperCase(), {})).length, 1);
        assert.deepEqual(captureWarnings(() => h(tag.toUpperCase(), { [attr.toUpperCase()]: '' })), []);
    }
});

test('presence diagnostics do not read an attribute accessor before serialization', () => {
    let reads = 0;
    const props = { get alt() { reads++; return reads === 1 ? 'first value' : undefined; } };
    let rendered;
    assert.deepEqual(captureWarnings(() => { rendered = String(h('img', props)); }), []);
    assert.equal(reads, 1);
    assert.equal(rendered, '<img alt="first value" />');
});

test('presence checks see earlier element plugin transforms without changing output', () => {
    const remove = use({ name: 'a11y-test-dynamic-alt', element(tag, props) {
        if (tag === 'img') return { props: { ...props, alt: undefined } };
    } });
    try {
        let rendered;
        const warnings = captureWarnings(() => { rendered = String(h('img', { alt: 'before', src: 'x' })); });
        assert.equal(warnings.length, 1);
        assert.equal(rendered, '<img src="x" />');
    } finally { remove(); }
});

test('positive tabindex diagnostics follow the first emitted native signed integer', () => {
    const positives = [
        { TABINDEX: 3 }, { tAbInDeX: '4' }, { tabIndex: '5more' }, { tabindex: '1e2' },
        { tabindex: '\r\n+6' }, { tabindex: 2147483647 }, { tabindex: 7n },
        { TABINDEX: 8, tabindex: 0 }, { tabindex: false, TABINDEX: 9 },
        { tabindex: null, tabIndex: 10 }, { tabindex: undefined, TABINDEX: 11 }
    ];
    const omissions = [
        { tabindex: 0 }, { tabindex: -1 }, { tabindex: '0x10' }, { tabindex: '0.5' },
        { tabindex: '.5' }, { tabindex: 'Infinity' }, { tabindex: true }, { tabindex: false },
        { tabindex: '2147483648' }, { tabindex: '\u00a01' }, { tabindex: '\u000b1' },
        { tabindex: 0, TABINDEX: 12 }, { tabindex: '', TABINDEX: 12 },
        Object.create({ tabindex: 12 }), Object.defineProperty({}, 'tabindex', { value: 12 })
    ];
    for (const props of positives) assert.equal(captureWarnings(() => h('button', props)).length, 1);
    for (const props of omissions) assert.deepEqual(captureWarnings(() => h('button', props)), []);
});

test('tabindex warnings do not change dynamic attribute reads or coerce objects', () => {
    let reads = 0, rendered;
    const getter = { get tabindex() { return ++reads === 1 ? 0 : 4; } };
    assert.deepEqual(captureWarnings(() => { rendered = String(h('button', getter)); }), []);
    assert.equal(reads, 1);
    assert.equal(rendered, '<button tabindex="0"></button>');
    reads = 0;
    const object = { tabindex: { toString() { return ++reads === 1 ? '0' : '5'; } } };
    assert.deepEqual(captureWarnings(() => { rendered = String(h('button', object)); }), []);
    assert.equal(reads, 1);
    assert.equal(rendered, '<button tabindex="0"></button>');
    assert.deepEqual(captureWarnings(() => { rendered = String(h('button', { tabindex: Symbol('1') })); }), []);
    assert.equal(rendered, '<button tabindex="Symbol(1)"></button>');
    reads = 0;
    const unknownFirst = { get tabindex() { reads++; return undefined; }, TABINDEX: 5 };
    assert.deepEqual(captureWarnings(() => { rendered = String(h('button', unknownFirst)); }), []);
    assert.equal(reads, 1);
    assert.equal(rendered, '<button TABINDEX="5"></button>');
});

test('tabindex diagnostics observe earlier plugin transforms', () => {
    const remove = use({ name: 'a11y-test-tabindex', element(tag, props) {
        if (tag === 'button') return { props: { ...props, TABINDEX: '3more' } };
    } });
    try {
        let rendered;
        assert.equal(captureWarnings(() => { rendered = String(h('button', null)); }).length, 1);
        assert.equal(rendered, '<button TABINDEX="3more"></button>');
    } finally { remove(); }
});
