import { h, renderToString, enableA11yWarnings, disableA11yWarnings, use } from 'lume-ssr';

const cases = [
    ['mixed tag and attribute', 'HtMl', () => ({ LaNg: 'en' }), 'en'],
    ['mixed attribute', 'html', () => ({ LANG: 'en' }), 'en'],
    ['mixed tag, absent', 'HTML', () => ({}), null],
    ['inherited', 'html', () => Object.create({ lang: 'en' }), null],
    ['non-enumerable', 'html', () => Object.defineProperty({}, 'lang', { value: 'en' }), null],
    ['omitted false', 'html', () => ({ lang: false }), null],
    ['omitted null', 'html', () => ({ lang: null }), null],
    ['omitted undefined', 'html', () => ({ lang: undefined }), null],
    ['bare', 'html', () => ({ lang: true }), ''],
    ['empty', 'html', () => ({ lang: '' }), ''],
    ['empty duplicate first', 'html', () => ({ LANG: '', lang: 'en' }), ''],
    ['nonempty duplicate first', 'html', () => ({ LANG: 'fr', lang: '' }), 'fr'],
    ['omitted duplicate first', 'html', () => ({ lang: false, LANG: 'fr' }), 'fr'],
    ['zero', 'html', () => ({ lang: 0 }), '0'],
    ['earlier transform', 'article', () => ({ language: '' }), ''],
    ['stateful getter', 'html', read => ({ get lang() { return read() === 1 ? 'en' : undefined; } }), 'en'],
    ['opaque value', 'html', read => ({ lang: { toString() { read(); return ''; } }, LANG: 'fr' }), '', false]
];

const rows = [];
for (const [name, tag, createProps, expectedLang, expectedWarning = !expectedLang] of cases) {
    const row = { name, expectedLang, expectedWarning };
    for (const mode of ['off', 'on']) {
        const warnings = [];
        let reads = 0;
        const remove = tag === 'article' ? use({ name: 'lang-probe-transform', element(type, props) {
            if (type === 'article') return { tag: 'HTML', props: { LANG: props.language } };
        } }) : null;
        if (mode === 'on') enableA11yWarnings(message => warnings.push(message));
        try {
            const html = await renderToString(h(tag, createProps(() => ++reads), h('body', null, 'probe')));
            row[mode] = { html, warnings, reads };
        } finally {
            disableA11yWarnings();
            remove?.();
        }
    }
    rows.push(row);
}
console.log(JSON.stringify({ node: process.version, rows }, null, 2));
