import assert from 'node:assert/strict';
import { h, renderToString } from 'lume-ssr';
import { parse } from 'parse5';
import { page, response, title } from './build/view.js';

const SVG = 'http://www.w3.org/2000/svg';
const MATH = 'http://www.w3.org/1998/Math/MathML';
const HTML = 'http://www.w3.org/1999/xhtml';
const nodes = root => [root, ...(root.childNodes ?? []).flatMap(nodes)];
const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value;
const byId = (root, id) => nodes(root).find(n => attr(n, 'id') === id);
const one = (root, tag) => nodes(root).find(n => n.tagName === tag);
const content = node => nodes(node).filter(n => n.nodeName === '#text').map(n => n.value).join('');

const html = await page();
const res = response();
assert.equal(res.status, 200);
assert.match(res.headers.get('content-type'), /^text\/html\b/);
assert.match(res.headers.get('content-security-policy'), /script-src 'none'/);
assert.equal(await res.text(), html);
const doc = parse(html, { scriptingEnabled: false });
const titleNode = byId(doc, 'chart-title');
assert.equal(titleNode.namespaceURI, SVG);
assert.equal(content(titleNode), title);
const chart = titleNode.parentNode;
assert.equal(chart.tagName, 'svg');
assert.equal(attr(chart, 'viewBox'), '0 0 220 100');
assert.equal(attr(chart, 'aria-labelledby'), 'chart-title chart-description');
assert.equal(byId(doc, 'chart-description').namespaceURI, SVG);
assert.equal(one(chart, 'linearGradient').namespaceURI, SVG);
assert.equal(attr(one(chart, 'stop'), 'stop-color'), '#334155');
const icon = nodes(doc).find(n => n.tagName === 'svg' && attr(n, 'aria-hidden') === 'true');
assert.equal(attr(one(icon, 'path'), 'stroke-width'), '2');
assert.equal(one(chart, 'foreignObject').namespaceURI, SVG);
assert.equal(one(one(chart, 'foreignObject'), 'div').namespaceURI, HTML);
assert.equal(one(doc, 'table').namespaceURI, HTML);
assert.deepEqual(nodes(doc).filter(n => n.tagName === 'th' && attr(n, 'scope') === 'row').map(content),
    ['Open & ready', 'Closed <review>']);
assert.equal(one(doc, 'math').namespaceURI, MATH);
assert.equal(attr(one(doc, 'mfrac'), 'displaystyle'), 'false');
assert.equal(nodes(doc).filter(n => n.tagName === 'script').length, 0);
assert.equal(nodes(doc).filter(n => n.tagName === 'review' || n.tagName === 'sample').length, 0);

// Explicit keyword strings and exact source spellings matter. The ordinary
// boolean shorthand contract does not implement all SVG/MathML attributes.
const probe = async (displaystyle, preserveAlpha, strokeName) => parse(await renderToString(
    h('main', null,
        h('math', null, h('mfrac', { displaystyle }, h('mn', null, 1), h('mn', null, 2))),
        h('svg', null, h('defs', null, h('filter', null,
            h('feConvolveMatrix', { preserveAlpha, order: 1, kernelMatrix: 1 }))),
            h('path', { [strokeName]: 2, d: 'M0 0 L1 1' }))
    )
));
const bad = await probe(false, true, 'strokeWidth');
assert.equal(attr(one(bad, 'mfrac'), 'displaystyle'), undefined);
assert.equal(attr(one(bad, 'feConvolveMatrix'), 'preserveAlpha'), '');
assert.equal(attr(one(bad, 'path'), 'stroke-width'), undefined);
assert.equal(attr(one(bad, 'path'), 'strokewidth'), '2');
const good = await probe('false', 'true', 'stroke-width');
assert.equal(attr(one(good, 'mfrac'), 'displaystyle'), 'false');
assert.equal(attr(one(good, 'feConvolveMatrix'), 'preserveAlpha'), 'true');
assert.equal(attr(one(good, 'path'), 'stroke-width'), '2');
console.log('Foreign-content response and HTML parser checks passed');
