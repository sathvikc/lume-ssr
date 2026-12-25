import assert from 'node:assert/strict';
import { h, Suspense, renderDocument, renderToStream, renderToString } from 'lume-ssr';
import { parse } from 'parse5';

const expected = process.argv[2] ?? 'safe';
assert(['baseline', 'safe'].includes(expected));
const child = '<done>&"';
function find(node, predicate) {
    if (predicate(node)) return node;
    for (const descendant of node.childNodes ?? []) {
        const result = find(descendant, predicate);
        if (result) return result;
    }
}
const attr = (node, name) => node?.attrs?.find(item => item.name === name)?.value;
const byId = (node, id) => find(node, item => attr(item, 'id') === id);
const text = node => (node?.childNodes ?? []).map(item => item.nodeName === '#text' ? item.value : text(item)).join('');
const liveMarker = tree => find(tree, item => attr(item, 'data-lume-boundary') !== undefined);
const read = stream => new Response(stream).text();
const blocked = (tag, fallback, final) => () => {
    const element = h(tag, { id: 'target' }, h(Suspense, { fallback }, Promise.resolve(final)));
    const inSelect = tag === 'option' || tag === 'optgroup';
    return renderDocument({ body: [h('main', null, inSelect ? h('select', null, element) : element)] });
};

const cases = [
    ['select', h('option', null, 'Loading'), h('option', { value: 'item' }, child)],
    ['option', 'Loading', child],
    ['optgroup', h('option', null, 'Loading'), h('option', null, child)],
    ['textarea', 'Loading', child],
    ['title', 'Loading', child],
    ['style', 'Loading', 'safe'],
    ['script', 'Loading', 'safe'],
    ['template', h('p', null, 'Loading'), h('p', null, child)],
    ['iframe', 'Loading', child],
    ['xmp', 'Loading', child],
    ['noembed', 'Loading', child],
    ['noframes', 'Loading', child],
    ['noscript', 'Loading', child],
    ['plaintext', 'Loading', child]
];
for (const [tag, fallback, final] of cases) {
    const page = blocked(tag, fallback, final);
    if (expected === 'baseline') {
        const html = await read(renderToStream(page));
        assert.match(html, /data-lume-boundary="0"/);
        assert.match(html, /data-lume-chunk="0"/);
        const tree = parse(html);
        const target = byId(tree, 'target');
        assert(target, tag);
        assert.equal(liveMarker(tree), undefined, tag + ' marker is not in the live tree');
        if (['textarea', 'title', 'style', 'script', 'iframe', 'xmp', 'noembed', 'noframes', 'noscript', 'plaintext'].includes(tag)) {
            assert.match(text(target), /data-lume-boundary="0"/);
        }
        if (tag === 'template') assert(liveMarker(target.content), 'marker is in inert template content');
        console.log(tag + ': renderer generated a swap, but parser has no live marker');
    } else {
        assert.throws(() => renderToStream(page), /Suspense.*<.*>.*progressive/i);
        console.log(tag + ': rejected before shell');
    }

    // The app can simply await a child or use resolved mode, with no markers.
    const resolved = await read(renderToStream(page, {}, { progressive: false }));
    assert.equal(resolved, await renderToString(page));
    assert.doesNotMatch(resolved, /data-lume-boundary|data-lume-chunk|window\.\$lume/);
}

// Real marker placement: keep interactive controls outside the replacement.
const form = () => h('form', { id: 'form' },
    h('textarea', { id: 'note', name: 'note' }, '\n' + child),
    h('select', { id: 'topics', name: 'topics', multiple: true },
        h('option', { value: 'a', selected: true }, 'A'),
        h('option', { value: 'b', selected: false }, 'B')),
    h('input', { id: 'notify', name: 'notify', type: 'checkbox', checked: true }),
    h('button', null, 'Submit'));
const page = () => renderDocument({ body: [h('main', null, form(),
    h('section', { id: 'status' }, h(Suspense, { fallback: h('p', null, 'Loading') },
        Promise.resolve(h('p', null, child)))))] });
const tree = parse(await read(renderToStream(page)));
assert.equal(liveMarker(byId(tree, 'form')), undefined);
assert(liveMarker(byId(tree, 'status')));
assert.equal(text(byId(tree, 'note')), '\n' + child);
assert.equal(attr(byId(tree, 'topics'), 'multiple'), '');
assert.equal(attr(byId(tree, 'notify'), 'checked'), '');
assert.equal(attr(byId(tree, 'topics').childNodes[0], 'selected'), '');
assert.equal(attr(byId(tree, 'topics').childNodes[1], 'selected'), undefined);

// A whole select can be replaced when no editable fallback is offered.
const whole = parse(await read(renderToStream(() => h('main', null,
    h(Suspense, { fallback: h('p', null, 'Loading choices') },
        Promise.resolve(h('select', { id: 'choices' }, h('option', null, child))))))));
assert(liveMarker(whole));
const template = find(whole, item => attr(item, 'data-lume-chunk') === '0');
assert.equal(text(byId(template.content, 'choices')), child);
console.log('Resolved mode, ordinary form shell and whole-select swap controls passed.');
