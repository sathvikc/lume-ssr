import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

// Pack both versions separately. The exact source inputs are constructed here, not
// read from timing outputs. All comparisons include UTF-8 encoding and byte equality.
const roots = process.argv.slice(2).filter(x => !x.startsWith('--'));
const mode = process.argv.find(x => x.startsWith('--')) ?? '--measure';

const section = (i, n, dense = false) => {
    const text = `Section ${i}: a plain public guide for reusable components. `;
    // Put sparse reserved characters near the middle of a large arbitrary text node.
    const q = text.repeat(Math.ceil(n / text.length)).slice(0, n);
    return dense ? q.replace(/ /g, '&<"') : q.slice(0, n / 2) + ' & <quoted> ' + q.slice(n / 2);
};
const notes = Array.from({ length: 24 }, (_, i) => section(i, 4096));
const denseNotes = Array.from({ length: 8 }, (_, i) => section(i, 512, true));
const cleanNotes = notes.map(x => x.replace(/[&<>]/g, '_'));
const rows = Array.from({ length: 100 }, (_, i) => ({ name: `User <${i}> “quoted”`, id: i }));
const variation = Array.from({ length: 18 }, (_, i) => section(i, 173 + i * 371));
// A second, distinct recipe set (frozen before the final candidate timing).
const extra = Array.from({ length: 20 }, (_, i) => {
    const line = `A ${i}th record — café 🌲 and テスト. `;
    const normal = line.repeat(29 + i * 17);
    return normal.slice(0, 37 + i * 29) + "<class='a'>&" + normal.slice(37 + i * 29);
});
const mixedLate = Array.from({ length: 8 }, (_, i) => extra[i] + '&<>"\''.repeat(120 + i * 17));
const mixedEarly = mixedLate.map((_, i) => '&<>"\''.repeat(100 + i) + extra[i]);
const all = [];
for (const root of roots) {
    const base = resolve(root, 'node_modules/lume-ssr');
    const { h, Fragment, renderToString, renderDocument, renderToStream, Suspense } = await import(pathToFileURL(resolve(base, 'src/index.js')));
    const { createInventoryHandler } = await import(pathToFileURL(resolve(base, 'examples/inventory/app.mjs')));
    const handler = createInventoryHandler();
    const row = ({ id, name }) => h('tr', { className: 'row', 'data-row': id }, h('td', null, id), h('td', null, name));
    const page = texts => renderDocument({ head: h('title', null, 'Public guide'), body: h('main', { className: 'guide' }, texts.map((text, i) => h('section', { id: 'topic-' + i }, h('h2', null, 'Topic ' + i), h('p', null, text)))) });
    const nested = () => {
        const inputs = rows.map(r => [h('span', null, r.id), [[h('a', { href: '/record/' + r.id, title: r.name }, r.name), false, null]]]);
        return renderToString(h(Fragment, null, inputs));
    };
    const asyncPage = async () => renderToString(h('ul', null, rows.map(r => Promise.resolve(h('li', { title: r.name }, r.id, ' ', r.name)))));
    const inventory = async () => {
        const r = await handler(new Request('http://local.invalid/?q=%3Cfine%3E'));
        assert.equal(r.status, 200);
        return await r.text();
    };
    const progressive = async () => {
        const stream = renderToStream(() => h('main', null, h(Suspense, { fallback: h('p', null, 'Loading'), children: Promise.resolve(h('pre', null, notes[0])) })), { nonce: 'fixed-bench-nonce' });
        return await new Response(stream).text();
    };
    all.push({ root, workloads: {
        'short-table': { n: 250, fn: () => renderToString(h('table', null, h('tbody', null, rows.map(r => h(row, r))))) },
        'long-clean-page': { n: 100, fn: () => page(cleanNotes) },
        'sparse-long-page': { n: 100, fn: () => page(notes) },
        'dense-escape-page': { n: 250, fn: () => page(denseNotes) },
        'size-varied-page': { n: 200, fn: () => page(variation) },
        'nested-fragments': { n: 250, fn: nested },
        'async-rows': { n: 80, fn: asyncPage },
        'actual-inventory': { n: 250, fn: inventory },
        'progressive-long': { n: 80, fn: progressive },
        ...(mode === '--confirm' ? {
            'fresh-unicode-sparse': { n: 100, fn: () => page(extra) },
            'fresh-late-dense': { n: 100, fn: () => page(mixedLate) },
            'fresh-early-dense': { n: 100, fn: () => page(mixedEarly) }
        } : {}),
    } });
}
const names = Object.keys(all[0].workloads);
const receipts = {};
for (const name of names) {
    const outputs = [];
    for (const pack of all) outputs.push(String(await pack.workloads[name].fn()));
    for (const out of outputs.slice(1)) assert.equal(out, outputs[0], name);
    receipts[name] = { bytes: Buffer.byteLength(outputs[0]), sha256: createHash('sha256').update(outputs[0]).digest('hex') };
}
if (mode === '--profile') {
    const w = all[0].workloads['sparse-long-page'];
    for (let i = 0; i < 2400; i++) Buffer.byteLength(w.fn());
    console.log(JSON.stringify(receipts));
} else {
    const out = [];
    const rounds = mode === '--quick' ? 3 : 7;
    const multiplier = mode === '--quick' ? 1 : 8;
    for (let round = 0; round < rounds; round++) {
        for (const name of names) {
            const result = { round, name, ms: [] };
            for (let k = 0; k < all.length; k++) {
                const j = round % 2 ? all.length - 1 - k : k;
                const w = all[j].workloads[name];
                const awaited = w.fn.constructor.name === 'AsyncFunction';
                let consumed = 0;
                for (let i = 0; i < Math.ceil(w.n * multiplier / 3); i++) {
                    const html = awaited ? await w.fn() : w.fn();
                    consumed += Buffer.byteLength(html);
                }
                const start = performance.now();
                for (let i = 0; i < w.n * multiplier; i++) {
                    const html = awaited ? await w.fn() : w.fn();
                    consumed += Buffer.byteLength(html);
                }
                result.ms[j] = (performance.now() - start) / (w.n * multiplier);
                assert.ok(consumed > 0);
            }
            out.push(result);
        }
    }
    console.log(JSON.stringify({ node: process.version, receipts, rounds, timings: out }, null, 2));
}
