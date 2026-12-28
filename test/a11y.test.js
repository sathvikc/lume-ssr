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

test('lang diagnostics follow the first known emitted attribute on HTML', () => {
    const cases = [
        ['HTML', { LaNg: 'en' }, '<HTML LaNg="en"></HTML>', false],
        ['HtMl', {}, '<HtMl></HtMl>', true],
        ['html', Object.create({ lang: 'en' }), '<html></html>', true],
        ['html', Object.defineProperty({}, 'lang', { value: 'en' }), '<html></html>', true],
        ['html', { lang: true }, '<html lang></html>', true],
        ['html', { lang: '' }, '<html lang=""></html>', true],
        ['html', { LANG: '', lang: 'en' }, '<html LANG="" lang="en"></html>', true],
        ['html', { LANG: 'fr', lang: '' }, '<html LANG="fr" lang=""></html>', false],
        ['html', { lang: 0 }, '<html lang="0"></html>', false],
        ['html', { lang: ' ' }, '<html lang=" "></html>', false],
        ['section', { lang: '' }, '<section lang=""></section>', false]
    ];
    for (const value of [false, null, undefined]) {
        cases.push(['html', { lang: value }, '<html></html>', true]);
        cases.push(['html', { lang: value, LANG: 'en' }, '<html LANG="en"></html>', false]);
    }
    for (const [tag, props, expected, warns] of cases) {
        const warnings = captureWarnings(() => assert.equal(String(h(tag, props)), expected));
        assert.deepEqual(warnings, warns ? ['<html> is missing a lang attribute (e.g. lang="en").'] : [], expected);
        assert.equal(String(h(tag, props)), expected);
    }
});

test('lang diagnostics leave unknown reads and conversions to the serializer', () => {
    let reads = 0;
    const read = () => ++reads === 1 ? 'en' : undefined;
    const assertRendered = (props, html, expectedReads = 1) => {
        const render = () => assert.equal(String(h('html', props)), html);
        for (const capture of [captureWarnings, fn => { fn(); return []; }]) {
            reads = 0;
            assert.deepEqual(capture(render), []);
            assert.equal(reads, expectedReads);
        }
    };
    assertRendered({ get lang() { return read(); } }, '<html lang="en"></html>');
    assertRendered({ get LANG() { reads++; return undefined; }, lang: '' }, '<html lang=""></html>');
    assertRendered({ lang: { toString() { reads++; return ''; } }, LANG: 'en' },
        '<html lang="" LANG="en"></html>');
    assert.deepEqual(captureWarnings(() => {
        assert.equal(String(h('html', { set lang(value) {}, LANG: 'en' })), '<html LANG="en"></html>');
    }), []);
    for (const props of [
        Object.create({ get lang() { assert.fail('inherited getter was read'); } }),
        Object.defineProperty({}, 'lang', { get() { assert.fail('hidden getter was read'); } })
    ]) {
        assert.equal(captureWarnings(() => assert.equal(String(h('html', props)), '<html></html>')).length, 1);
    }
});

test('lang diagnostics see tags and props transformed by earlier element plugins', () => {
    const remove = use({ name: 'a11y-test-lang', element(tag, props) {
        if (tag === 'section') return { tag: 'HTML', props: { LANG: props.language } };
    } });
    try {
        assert.deepEqual(captureWarnings(() => {
            assert.equal(String(h('section', { language: 'fr' })), '<HTML LANG="fr"></HTML>');
        }), []);
        assert.equal(captureWarnings(() => {
            assert.equal(String(h('section', { language: '' })), '<HTML LANG=""></HTML>');
        }).length, 1);
    } finally { remove(); }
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

test('missing alt and href diagnostics follow emitted attribute presence', () => {
    for (const [tag, attr] of [['img', 'alt'], ['a', 'href']]) {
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

test('click diagnostics follow case-insensitive emitted string handlers on div and span', () => {
    for (const tag of ['div', 'DIV', 'span', 'SpAn']) {
        for (const name of ['onclick', 'onClick', 'ONCLICK', 'OnClIcK']) {
            for (const value of ['return false', '', ' \t']) {
                assert.equal(captureWarnings(() => h(tag, { [name]: value })).length, 1);
            }
            for (const value of [false, true, null, undefined, 5, Symbol('click'), () => {}, {}]) {
                assert.deepEqual(captureWarnings(() => h(tag, { [name]: value })), []);
            }
        }
    }
    for (const props of [
        Object.create({ onclick: 'return false' }),
        Object.defineProperty({}, 'onClick', { value: 'return false' }),
        { 'onclicK': 'return false' }, { 'data-onclick': 'return false' }
    ]) assert.deepEqual(captureWarnings(() => h('div', props)), []);
    for (const props of [
        { onclick: null, ONCLICK: 'return false' },
        { onclick: '', ONCLICK: 'return false' },
        { ONCLICK: 'return false', onclick: '' }
    ]) assert.equal(captureWarnings(() => h('div', props)).length, 1);
    for (const tag of ['button', 'input', 'action-card']) {
        assert.deepEqual(captureWarnings(() => h(tag, { ONCLICK: 'return false' })), []);
    }
});

test('click warnings do not read accessors or coerce omitted objects', () => {
    for (const name of ['onclick', 'onClick', 'ONCLICK']) {
        let reads = 0, rendered;
        const props = { get [name]() { return ++reads === 1 ? 'return false' : undefined; } };
        assert.deepEqual(captureWarnings(() => { rendered = String(h('div', props)); }), []);
        assert.equal(reads, 1);
        assert.equal(rendered, '<div onclick="return false"></div>');
    }
    let reads = 0, rendered;
    const unknownFirst = { get onclick() { reads++; return undefined; }, ONCLICK: 'return false' };
    assert.deepEqual(captureWarnings(() => { rendered = String(h('div', unknownFirst)); }), []);
    assert.equal(reads, 1);
    assert.equal(rendered, '<div onclick="return false"></div>');
    const omitted = [
        Object.create({ get onclick() { throw new Error('must not read inherited'); } }),
        Object.defineProperty({}, 'onClick', { get() { throw new Error('must not read hidden'); } })
    ];
    for (const props of omitted) {
        assert.deepEqual(captureWarnings(() => { rendered = String(h('div', props)); }), []);
        assert.equal(rendered, '<div></div>');
    }
    const error = new Error('serializer getter error');
    reads = 0;
    const throwing = { get onclick() { reads++; throw error; } };
    captureWarnings(() => assert.throws(() => h('div', throwing), caught => caught === error));
    assert.equal(reads, 1);
    const object = { onclick: { toString() { throw new Error('must not coerce'); } } };
    assert.deepEqual(captureWarnings(() => { rendered = String(h('span', object)); }), []);
    assert.equal(rendered, '<span></span>');
});

test('click diagnostics see earlier element transforms', () => {
    const remove = use({ name: 'a11y-test-click', element(tag) {
        if (tag === 'div') return { tag: 'SPAN', props: { ONCLICK: 'return false' } };
    } });
    try {
        let rendered;
        assert.equal(captureWarnings(() => { rendered = String(h('div', null)); }).length, 1);
        assert.equal(rendered, '<SPAN onclick="return false"></SPAN>');
    } finally { remove(); }
});

test('click diagnostics reuse the existing plugin key enumeration', () => {
    let keyReads = 0;
    const props = new Proxy({ onclick: 'return false' }, {
        ownKeys(target) { keyReads++; return Reflect.ownKeys(target); }
    });
    assert.equal(String(h('div', props)), '<div onclick="return false"></div>');
    assert.equal(keyReads, 1); // serializer only
    keyReads = 0;
    assert.equal(captureWarnings(() => h('div', props)).length, 1);
    assert.equal(keyReads, 2); // existing diagnostic enumeration plus serializer
});

test('iframe title warning follows the first known emitted nonempty title', () => {
    const cases = [
        [null, true],
        [{}, true],
        [{ title: '' }, true],
        [{ title: ' \t\n\r\f' }, true],
        [{ title: ' ' }, true],
        [{ title: ' ' }, true],
        [{ title: true }, true],
        [{ TITLE: '', title: 'late' }, true],
        [{ TITLE: 'first', title: '' }, false],
        [{ title: 0 }, false],
        [{ title: '  Report  ' }, false],
        [{ title: { toString() { return 'Report'; } } }, false],
        [{ 'aria-label': 'Report' }, true],
        [{ 'aria-labelledby': 'heading' }, true],
        [Object.create({ title: 'Inherited' }), true],
        [Object.defineProperty({}, 'title', { value: 'Hidden' }), true],
        [{ set title(value) {} }, true],
        [{ set title(value) {}, TITLE: 'Report' }, false]
    ];
    for (const value of [false, null, undefined]) {
        cases.push([{ title: value }, true], [{ title: value, TITLE: 'Report' }, false]);
    }
    for (const [props, warns] of cases) {
        for (const tag of ['iframe', 'IFRAME']) {
            const disabled = String(h(tag, props));
            const warnings = captureWarnings(() => assert.equal(String(h(tag, props)), disabled));
            assert.deepEqual(warnings, warns ? ['<iframe> needs a non-empty title attribute describing its content.'] : []);
        }
    }
    assert.deepEqual(captureWarnings(() => h('div', { title: '' })), []);
});

test('iframe title warnings never pre-read getters or coerce unknown attributes', () => {
    let reads = 0, conversions = 0;
    const props = { get title() { reads++; return reads === 1 ? '' : 'Later'; } };
    const object = { title: { toString() { conversions++; return conversions === 1 ? '' : 'Later'; } } };
    for (const capture of [captureWarnings, fn => { fn(); return []; }]) {
        reads = conversions = 0;
        assert.deepEqual(capture(() => {
            assert.equal(String(h('iframe', props)), '<iframe title=""></iframe>');
            assert.equal(String(h('iframe', object)), '<iframe title=""></iframe>');
        }), []);
        assert.equal(reads, 1);
        assert.equal(conversions, 1);
    }
    reads = 0;
    const unknownFirst = { get TITLE() { reads++; return undefined; }, title: '' };
    assert.deepEqual(captureWarnings(() => assert.equal(String(h('iframe', unknownFirst)), '<iframe title=""></iframe>')), []);
    assert.equal(reads, 1);
    const error = new Error('title getter failed');
    reads = 0;
    captureWarnings(() => assert.throws(() => h('iframe', { get title() { reads++; throw error; } }), caught => caught === error));
    assert.equal(reads, 1);
});

test('iframe titles see the attributes emitted by earlier plugins', () => {
    const remove = use({ name: 'a11y-test-frame-title', element(tag) {
        if (tag === 'frame-demo') return { tag: 'IFRAME', props: { TITLE: '' } };
    } });
    try {
        assert.equal(captureWarnings(() => assert.equal(String(h('frame-demo', { title: 'before' })), '<IFRAME TITLE=""></IFRAME>')).length, 1);
    } finally { remove(); }
});

test('setter-only image and link attributes are absent unless another spelling emits', () => {
    for (const [tag, attr] of [['img', 'alt'], ['a', 'href']]) {
        const upper = attr.toUpperCase();
        const props = other => Object.assign(Object.defineProperty({}, upper, {
            enumerable: true,
            set() { assert.fail('setter was called'); }
        }), other);
        const cases = [
            [props({}), true],
            [props({ [attr]: null }), true],
            [props({ [attr]: '' }), false],
            [props({ [attr]: 'present' }), false],
            [Object.defineProperty({ [attr]: '' }, upper, { enumerable: true, set() { assert.fail('setter was called'); } }), false]
        ];
        for (const [input, shouldWarn] of cases) {
            const ordinary = String(h(tag, input));
            const warnings = captureWarnings(() => assert.equal(String(h(tag, input)), ordinary));
            assert.equal(warnings.length, shouldWarn ? 1 : 0, ordinary);
            if (shouldWarn) assert.match(warnings[0], new RegExp(attr));
        }
        let reads = 0;
        const unknown = Object.defineProperty({}, upper, {
            enumerable: true,
            get() { reads++; return undefined; }
        });
        assert.deepEqual(captureWarnings(() => h(tag, unknown)), []);
        assert.equal(reads, 1);
    }
});

test('setter-only spellings do not hide later positive tabindex or string click attributes', () => {
    const setter = (key, rest) => Object.assign(Object.defineProperty({}, key, {
        enumerable: true,
        set() { assert.fail('setter was called'); }
    }), rest);
    const cases = [
        ['div', setter('TABINDEX', { tabindex: 4 }), '<div tabindex="4"></div>', /Positive tabindex \(4\)/],
        ['div', setter('TABINDEX', { TabIndex: null, tabindex: 5 }), '<div tabindex="5"></div>', /Positive tabindex \(5\)/],
        ['div', setter('TABINDEX', { tabindex: -1 }), '<div tabindex="-1"></div>', null],
        ['div', setter('TABINDEX', {}), '<div></div>', null],
        ['span', setter('ONCLICK', { onclick: 'return true' }), '<span onclick="return true"></span>', /Click handler/],
        ['span', setter('ONCLICK', { OnClick: null, onclick: 'return true' }), '<span onclick="return true"></span>', /Click handler/],
        ['span', setter('ONCLICK', { onclick: () => {} }), '<span></span>', null],
        ['span', setter('ONCLICK', {}), '<span></span>', null]
    ];
    for (const [tag, props, html, warning] of cases) {
        assert.equal(String(h(tag, props)), html);
        const warnings = captureWarnings(() => assert.equal(String(h(tag, props)), html));
        assert.equal(warnings.length, warning ? 1 : 0, html);
        if (warning) assert.match(warnings[0], warning);
    }
    let reads = 0;
    const unknownTab = { get TABINDEX() { reads++; return undefined; }, tabindex: 4 };
    const unknownClick = { get ONCLICK() { reads++; return undefined; }, onclick: 'return true' };
    assert.deepEqual(captureWarnings(() => {
        assert.equal(String(h('div', unknownTab)), '<div tabindex="4"></div>');
        assert.equal(String(h('span', unknownClick)), '<span onclick="return true"></span>');
    }), []);
    assert.equal(reads, 2);
});

test('presence diagnostics observe an omitted setter-only attribute from an earlier plugin', () => {
    const remove = use({
        name: 'a11y-test-setter',
        element(tag) {
            if (tag === 'img') return { props: { set alt(_) { assert.fail('setter was called'); } } };
        }
    });
    try {
        const ordinary = String(h('img', { alt: 'replaced' }));
        assert.equal(ordinary, '<img />');
        const warnings = captureWarnings(() => assert.equal(String(h('img', { alt: 'replaced' })), ordinary));
        assert.equal(warnings.length, 1);
        assert.match(warnings[0], /alt/);
    } finally { remove(); }
});
