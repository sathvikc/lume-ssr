// Exercise the three compatibility subpaths and both automatic runtimes
// as actual package imports under strict NodeNext and Bundler resolution.
import * as root from 'lume-ssr';
import { h, Fragment, renderChildren } from 'lume-ssr/jsx';
import { renderToString, renderDocument, renderArray, serializeState } from 'lume-ssr/render';
import { SafeString, raw, escapeHtml, formatAttributes, formatStyle,
    isSelfClosing, camelToKebab } from 'lume-ssr/utils';
import { jsx, jsxs, Fragment as AutoFragment } from 'lume-ssr/jsx-runtime';
import { jsxDEV, Fragment as DevFragment } from 'lume-ssr/jsx-dev-runtime';

const safe: root.SafeString = raw('<b>ok</b>');
const base: SafeString = new root.SafeString('<i>ok</i>');
const expected = 'a &amp; b<b>ok</b><i>ok</i>';
const output: string | Promise<string> = renderToString(h(Fragment, null, 'a & b', safe, base));
if (await output !== expected ||
    await renderChildren(['a & b', safe, base]) !== expected ||
    await renderArray([1, 2], n => String(n)) !== '12' ||
    !(await renderDocument({ body: output, htmlAttrs: { dir: "rtl" }, bodyAttrs: { className: "docs" } })).includes(expected) ||
    !String(serializeState({ text: '</script>' })).includes('\\u003c') ||
    escapeHtml('<x>') !== '&lt;x&gt;' ||
    formatAttributes({ title: '"&' }) !== ' title="&quot;&amp;"' ||
    formatStyle({ fontSize: '12px' }) !== 'font-size: 12px' ||
    !isSelfClosing('IMG') || isSelfClosing('div') || camelToKebab('fontSize') !== 'font-size') {
    throw new Error('Unexpected compatibility subpath output');
}

if (root.SafeString !== SafeString || root.h !== h || root.Fragment !== Fragment ||
    root.renderToString !== renderToString || AutoFragment !== Fragment || DevFragment !== Fragment ||
    String(await jsx('p', { children: '<data>' })) !== '<p>&lt;data&gt;</p>' ||
    String(await jsxs('p', { children: ['a', '&'] })) !== '<p>a&amp;</p>' ||
    String(await jsxDEV('p', { children: '<data>' })) !== '<p>&lt;data&gt;</p>') {
    throw new Error('Inconsistent compatibility exports or JSX runtime');
}

// @ts-expect-error The wrapper remains nominal across the entry points.
if (false) { const wrong: SafeString = { toString: () => '<p>not trusted</p>' }; }
// @ts-expect-error Public utility tags are strings, not numbers.
if (false) isSelfClosing(2);
// @ts-expect-error Async results must not match the sync overload.
if (false) { const wrong: string = renderToString(Promise.resolve('text')); }

const documentSync: string = renderDocument({ htmlAttrs: { dir: 'rtl' }, bodyAttrs: { id: 'main' } });
if (!documentSync.includes('<html lang="en" dir="rtl">') || !documentSync.includes('<body id="main">')) throw new Error('Custom document attributes');
// @ts-expect-error Attribute maps are objects, not serialized HTML.
if (false) renderDocument({ bodyAttrs: 'class="bad"' });

const composedSync: string = renderDocument({ head: [safe, [base]] as const });
const composedAsync: Promise<string> = renderDocument({ body: Promise.resolve([safe, Promise.resolve(base)]) });
const composedMixed: string | Promise<string> = renderDocument({ scripts: [[Promise.resolve(safe)]] });
if (!composedSync.includes('<b>ok</b><i>ok</i>') ||
    !(await composedAsync).includes('<b>ok</b><i>ok</i>') ||
    !(await composedMixed).includes('<b>ok</b>')) throw new Error('Document slots');
// @ts-expect-error A potentially asynchronous nested slot cannot promise synchronous output.
if (false) { const wrong: string = renderDocument({ body: [Promise.resolve(safe)] }); }
// @ts-expect-error Arbitrary objects aren't trusted markup.
if (false) renderDocument({ head: [{ title: 'no' }] });
// @ts-expect-error Numeric children are not document markup, use h() to render data.
if (false) renderDocument({ head: Promise.resolve([42]) });
