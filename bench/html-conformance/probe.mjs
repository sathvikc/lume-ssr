import assert from 'node:assert/strict';
import { h, renderToString, renderToStream, Suspense } from 'lume-ssr';
import { parse } from 'parse5';
const text = '😃 <marker> &amp; \' " </textarea></title> \u2028';
const make = () => h('main', { writingsuggestions: true },
    h('textarea', { id:'off', writingsuggestions:false, spellcheck:false, title:text }, '\n', Promise.resolve(text)),
    h('section', { id:'hidden', hidden:'until-found', contenteditable:'plaintext-only' }),
    h('x-widget', { id:'custom', draggable:'false', 'aria-expanded': false, 'data-note':text }, text),
    h('section', { id:'parent', writingsuggestions:false },
        h('textarea', { id:'inherit' }, text),
        h('textarea', { id:'on', WritingSuggestions:true }, text)),
    h('svg', { id:'svg', viewBox:'0 0 5 5' }, h('foreignObject', null,h('div',{id:'html'},text))),
    h('math', {id:'math'},h('mtext',null,h('span',{id:'math-html'},text))),
    h('input', {id:'void', disabled:true, checked:false}, 'discard-me'));
const html = await renderToString(make());
const stream = await new Response(renderToStream(make, {}, { progressive: false })).text();
assert.equal(stream,html);

// Distinguish the resolved option from the default progressive stream.
const Late = async () => h('p', null, 'final & value');
const Suspended = () => h('main', null,
    h(Suspense, { fallback: h('p', null, 'waiting') }, h(Late, null)));
const expectedResolved = '<main><p>final &amp; value</p></main>';
assert.equal(await renderToString(Suspended()), expectedResolved);
assert.equal(await new Response(renderToStream(Suspended, {}, { progressive: false })).text(), expectedResolved);
const progressive = await new Response(renderToStream(Suspended)).text();
assert.notEqual(progressive, expectedResolved);
assert.ok(progressive.includes('<p>waiting</p>'));
assert.ok(progressive.includes('<script'));
assert.ok(progressive.includes('<p>final &amp; value</p>'));
const nodes = root => [root, ...(root.childNodes ?? []).flatMap(nodes)];
const doc = parse(html, {scriptingEnabled:false});
const attr = (n, name) => n.attrs?.find(a=>a.name===name)?.value;
const byId = id => nodes(doc).find(n=>attr(n,'id')===id);
const content = n => nodes(n).filter(n=>n.nodeName==='#text').map(n=>n.value).join('');
assert.equal(attr(byId('off'),'spellcheck'),'false');
assert.equal(attr(byId('off'),'title'),text);
assert.equal(content(byId('off')),'\n'+text);
assert.equal(attr(byId('hidden'),'hidden'),'until-found');
assert.equal(attr(byId('hidden'),'contenteditable'),'plaintext-only');
assert.equal(attr(byId('custom'),'aria-expanded'),'false');
assert.equal(attr(byId('custom'),'draggable'),'false');
assert.equal(attr(byId('custom'),'data-note'),text);
assert.equal(content(byId('custom')),text);
assert.equal(byId('svg').namespaceURI,'http://www.w3.org/2000/svg');
assert.equal(byId('math').namespaceURI,'http://www.w3.org/1998/Math/MathML');
for (const id of ['html','math-html']) assert.equal(byId(id).namespaceURI,'http://www.w3.org/1999/xhtml');
assert.equal(attr(byId('void'),'disabled'),'');
assert.equal(attr(byId('void'),'checked'),undefined);
assert.ok(!html.includes('discard-me'));
assert.equal(nodes(doc).filter(n=>n.tagName==='marker').length,0);
const actual = ['off','parent','inherit','on'].map(id=>attr(byId(id),'writingsuggestions') ?? null);
console.log(JSON.stringify({controls:'pass',suspense:'resolved and default progressive distinguished',actual,expected:['false','false',null,'true']}));
assert.deepEqual(actual,['false','false',null,'true']);
