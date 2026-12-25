// Untimed independent parsed-tree oracle. No renderer is the reference.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { parseFragment } from 'parse5';
import { engines, load } from './adapters.mjs';
import { render, variants, workloads } from './build/workloads.js';

const ns = 'http://www.w3.org/1999/xhtml';
const digest = value => createHash('sha256').update(value).digest('hex');
function attributes(props) {
    return Object.entries(props ?? {}).filter(([, value]) => value !== false)
        .map(([name, value]) => [name, value === true ? '' : value]).sort(([a], [b]) => a.localeCompare(b));
}
function node(tag, props, children) {
    return { namespace: ns, tag, attributes: attributes(props), children };
}
const oracle = {
    el: (tag, props, ...children) => node(tag, props, children.flat(Infinity).filter(child => child !== null)),
    text: (tag, props, value) => node(tag, props, [value])
};
function canonical(element, counts) {
    if (element.nodeName === '#text') return element.value;
    if (element.nodeName === '#comment') {
        counts.comments++;
        return null;
    }
    const attrs = element.attrs.map(({ name, value }) => [name, name === 'disabled' ? '' : value])
        .sort(([a], [b]) => a.localeCompare(b));
    const children = [];
    for (const child of element.childNodes ?? []) {
        const normalized = canonical(child, counts);
        if (normalized === null) continue;
        if (typeof normalized === 'string' && typeof children.at(-1) === 'string') children[children.length - 1] += normalized;
        else children.push(normalized);
    }
    return { namespace: element.namespaceURI, tag: element.tagName, attributes: attrs, children };
}
// Negative control: the unadapted Kita attribute does not preserve literal
// entity-looking data. The measured adapter adds ampersand encoding.
const { createElement } = await import('@kitajs/html');
const unsafeEquivalent = parseFragment(createElement('p', { title: '&copy;' }, 'x'));
assert.equal(unsafeEquivalent.childNodes[0].attrs[0].value, '©');
const receipt = {};
for (const name of engines) {
    const adapter = await load(name);
    receipt[name] = {};
    for (const workload of workloads) {
        receipt[name][workload] = [];
        for (let variant = 0; variant < variants; variant++) {
            const output = adapter.finish(render(adapter.factory, workload, variant));
            assert.equal(typeof output, 'string', name + '/' + workload);
            const parsed = parseFragment(output);
            const counts = { comments: 0 };
            assert.equal(parsed.childNodes.length, 1);
            const observed = canonical(parsed.childNodes[0], counts);
            assert.deepEqual(observed, render(oracle, workload, variant), name + '/' + workload + '/' + variant);
            receipt[name][workload].push({ bytes: Buffer.byteLength(output), sha256: digest(output),
                semanticSha256: digest(JSON.stringify(observed)), ...counts });
        }
    }
    console.log(name, 'all 32 variants match independent tree');
}
writeFileSync(process.argv[2] ?? 'checks.json', JSON.stringify(receipt, null, 2) + '\n');
