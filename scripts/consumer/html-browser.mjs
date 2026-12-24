// A clean installed-package test using only a synthetic document and no network.
import assert from 'node:assert/strict';
import { h, Fragment, raw, renderToString, renderDocument, serializeState } from 'lume-ssr';

const { chromium, firefox } = await import(process.argv[2] || 'playwright-core');
const browser = process.argv[3] === 'firefox' ? await firefox.launch() :
    await chromium.launch({ executablePath: process.argv[3] });
const inert = '"><i data-inert>note</i>&</textarea></style></script></template>\u2028\u2029';
const cases = ['onclick', 'onClick', 'OnClick', 'ONCLICK', 'oNClick'];
const privateHandler = () => 'inert server-only marker';
const head = await renderToString([
    h('meta', { 'http-equiv': 'Content-Security-Policy',
        content: "default-src 'none'; style-src 'unsafe-inline'; script-src 'none'" }),
    h('style', null, '#escaped::before { content: "marker text"; }'),
    h('style', null, raw('#trusted::before { content: "marker text"; }'))
]);
const body = h('main', null,
    cases.map((name, index) => h('button', { id: 'fn-' + index, [name]: privateHandler })),
    h('button', { id: 'trusted-event', OnClick: 'return false' }),
    h('i', { id: 'mixed', SPELLCHECK: false, DRAGGABLE: true, 'Aria-hidden': false }),
    h('code', { id: 'notranslate', TRANSLATE: false }, 'npm install lume-ssr'),
    h('div', { translate: 'no' },
        h('span', { id: 'translate-again', translate: true }, 'Translate me')),
    h('form', { autocorrect: 'on' },
        h('input', { id: 'no-autocorrect', AutoCorrect: false })),
    h('form', { autocorrect: 'off' },
        h('textarea', { id: 'autocorrect-again', autocorrect: true })),
    h('svg', { id: 'vector', viewBox: '0 0 1 1' },
        h('defs', null, h('filter', null, h('feGaussianBlur', { stdDeviation: 2 })))),
    h('TEXTAREA', { id: 'textarea' }, ['\r\n', h(Fragment, null, Promise.resolve('\n' + inert))]),
    h('pre', { id: 'pre' }, '\n\n' + inert),
    h('listing', { id: 'listing' }, Promise.resolve('\r' + inert)),
    h('textarea', { id: 'verbatim', dangerouslySetInnerHTML: { __html: '\ntrusted' } }),
    raw('<pre id="raw">\ntrusted</pre>'),
    h('div', { id: 'escaped', title: inert }, inert),
    h('div', { id: 'trusted' }),
    h('article', { id: 'clamped', style: {
        display: '-webkit-box', overflow: 'hidden', lineHeight: '20px', whiteSpace: 'pre',
        webkitBoxOrient: 'vertical', WebkitLineClamp: 2
    } }, 'one\ntwo\nthree\nfour'),
    h('select', null, h('option', { id: 'option', value: inert }, inert))
);
try {
    const page = await browser.newPage({ javaScriptEnabled: false });
    await page.route('**/*', route => route.abort());
    await page.setContent(await renderDocument({ head, body, scripts: serializeState({ inert }), lang: "ar", htmlAttrs: { dir: "rtl", "data-theme": "dark", LANG: "ignored" }, bodyAttrs: { className: "docs", title: inert, onLoad: privateHandler } }));
    assert.equal(await page.locator('html').getAttribute('lang'), 'ar');
    assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    assert.equal(await page.locator('body').getAttribute('class'), 'docs');
    assert.equal(await page.locator('body').getAttribute('title'), inert);
    assert.equal(await page.locator('body').getAttribute('onload'), null);
    for (let index = 0; index < cases.length; index++) {
        assert.equal(await page.locator('#fn-' + index).getAttribute('onclick'), null);
    }
    assert.equal(await page.locator('#trusted-event').getAttribute('onclick'), 'return false');
    assert.deepEqual(await page.locator('#mixed').evaluate(el => ({
        spellcheck: el.spellcheck, draggable: el.draggable, ariaHidden: el.getAttribute('aria-hidden')
    })), { spellcheck: false, draggable: true, ariaHidden: 'false' });
    assert.equal(await page.locator('#notranslate').getAttribute('translate'), 'no');
    assert.equal(await page.locator('#notranslate').evaluate(el => el.translate), false);
    assert.equal(await page.locator('#translate-again').getAttribute('translate'), 'yes');
    assert.equal(await page.locator('#translate-again').evaluate(el => el.translate), true);
    for (const [id, keyword, enabled] of [
        ['#no-autocorrect', 'off', false], ['#autocorrect-again', 'on', true]
    ]) {
        const control = page.locator(id);
        assert.equal(await control.getAttribute('autocorrect'), keyword);
        // Some browsers do not yet implement the boolean IDL getter.
        const reflected = await control.evaluate(el => 'autocorrect' in el ? el.autocorrect : null);
        if (reflected !== null) assert.equal(reflected, enabled);
    }
    assert.equal(await page.locator('#vector').getAttribute('viewBox'), '0 0 1 1');
    assert.equal(await page.locator('feGaussianBlur').getAttribute('stdDeviation'), '2');
    assert.equal(await page.locator('#textarea').inputValue(), '\n\n' + inert);
    assert.equal(await page.locator('#pre').textContent(), '\n\n' + inert);
    assert.equal(await page.locator('#listing').textContent(), '\n' + inert);
    assert.equal(await page.locator('#verbatim').inputValue(), 'trusted');
    assert.equal(await page.locator('#raw').textContent(), 'trusted');
    assert.equal(await page.locator('#escaped').textContent(), inert);
    assert.equal(await page.locator('#escaped').getAttribute('title'), inert);
    assert.equal(await page.locator('#option').textContent(), inert);
    assert.equal(await page.locator('#option').getAttribute('value'), inert);
    assert.equal(await page.locator('[data-inert]').count(), 0);
    assert.deepEqual(JSON.parse(await page.locator('#__lume_state__').textContent()), { inert });
    assert.equal(await page.locator('#escaped').evaluate(el => getComputedStyle(el, '::before').content), 'none');
    assert.equal(await page.locator('#trusted').evaluate(el => getComputedStyle(el, '::before').content), '"marker text"');
    const card = await page.locator('#clamped').evaluate(el => ({
        supported: CSS.supports('-webkit-line-clamp', '2'),
        lines: getComputedStyle(el).getPropertyValue('-webkit-line-clamp'),
        height: el.clientHeight
    }));
    if (card.supported) {
        assert.equal(card.lines, '2');
        assert.equal(card.height, 40);
    }
    await page.close();
    console.log(browser.browserType().name(), browser.version(), 'passed parsed HTML and raw-text checks');
} finally {
    await browser.close();
}
