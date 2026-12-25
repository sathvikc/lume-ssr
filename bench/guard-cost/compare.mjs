import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';

const paths = process.argv.slice(2, 4);
assert.equal(paths.length, 2, 'Supply two installed lume-ssr entry paths');
const modules = await Promise.all(paths.map(path => import(pathToFileURL(path))));
const rows = Array.from({ length: 100 }, (_, index) => ['Item <' + index + '>', String(index), 'Ready & safe']);
const denseText = '<>&"\''.repeat(256) + '日本語';
const input = '\nA & <B>';
function table(h) {
    return h('table', null, h('tbody', null, rows.map(row =>
        h('tr', null, row.map(cell => h('td', null, cell))))));
}
function controls(h) {
    return h('form', { action: '/preview', method: 'post' },
        h('textarea', { name: 'note' }, input),
        h('select', { name: 'topic' }, h('option', { selected: true }, 'One')));
}
function status(h, Suspense, promise = Promise.resolve('Ready')) {
    return h(Suspense, { fallback: h('p', null, 'Waiting') }, h('p', null, promise));
}
function stream(renderToStream, page) {
    return new Response(renderToStream(page)).text();
}

const workloads = [
    { name: 'buffered-small', count: 10000, run: ({ h, renderToString }) =>
        renderToString(() => h('main', null, h('h1', null, 'Preview'), controls(h))) },
    { name: 'buffered-dense', count: 500, run: ({ h, renderToString }) =>
        renderToString(() => h('main', null, Array.from({ length: 10 }, () => h('p', { title: denseText }, denseText)))) },
    { name: 'progressive-no-boundary', count: 500, async: true, run: ({ h, renderToStream }) =>
        stream(renderToStream, () => h('main', null, table(h), controls(h))) },
    { name: 'progressive-first', count: 500, async: true, run: ({ h, Suspense, renderToStream }) =>
        stream(renderToStream, () => h('main', null, status(h, Suspense), table(h), controls(h))) },
    { name: 'progressive-last', count: 500, async: true, run: ({ h, Suspense, renderToStream }) =>
        stream(renderToStream, () => h('main', null, table(h), controls(h), status(h, Suspense))) },
    { name: 'async-joined', count: 900, async: true, run: ({ h, Suspense, renderToStream }) =>
        stream(renderToStream, () => h('main', null, status(h, Suspense),
            h('select', null, Promise.resolve(h('option', null, 'First')), [
                Promise.resolve(h('option', null, 'Second')), h('option', null, 'Third')
            ]), h('textarea', null, Promise.resolve(input)))) },
    { name: 'cancel-read', count: 900, async: true, run: async ({ h, Suspense, renderToStream }) => {
        let resolve;
        const slow = new Promise(done => { resolve = done; });
        const reader = renderToStream(() => h('main', null, status(h, Suspense, slow), controls(h))).getReader();
        const { value, done } = await reader.read();
        assert.equal(done, false);
        await reader.cancel();
        resolve('Unused');
        assert.equal((await reader.read()).done, true);
        return new TextDecoder().decode(value);
    } },
    { name: 'abort-read', count: 900, async: true, run: async ({ h, Suspense, renderToStream }) => {
        let resolve;
        const slow = new Promise(done => { resolve = done; });
        const controller = new AbortController();
        const reader = renderToStream(() => h('main', null, status(h, Suspense, slow), controls(h)),
            {}, { signal: controller.signal }).getReader();
        const first = await reader.read();
        const reason = new Error('closed');
        controller.abort(reason);
        await assert.rejects(reader.read(), error => error === reason);
        resolve('Unused');
        return new TextDecoder().decode(first.value);
    } }
];

const selected = process.argv[4];
const rounds = Number(process.env.ROUNDS || 6);
const median = array => {
    const sorted = array.toSorted((a, b) => a - b);
    const middle = sorted.length >> 1;
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const hash = value => createHash('sha256').update(value).digest('hex');
console.log(JSON.stringify({ paths, node: process.version, rounds, explicitGC: typeof global.gc === 'function' }));
for (const work of workloads.filter(work => !selected || work.name === selected)) {
    const expected = await work.run(modules[0]);
    assert.equal(await work.run(modules[1]), expected);
    const batches = [[], []];
    // Warm both modules using the same fixture; no changes to workloads between comparisons.
    async function batch(index, count) {
        let output;
        const start = performance.now();
        const cpu = process.cpuUsage();
        if (work.async) {
            for (let i = 0; i < count; i++) output = await work.run(modules[index]);
        } else {
            for (let i = 0; i < count; i++) output = work.run(modules[index]);
        }
        const elapsed = performance.now() - start;
        const used = process.cpuUsage(cpu);
        assert.equal(output, expected);
        return { wall: Math.round(count * 1000 / elapsed), cpu: Math.round(count * 1000000 / (used.user + used.system)) };
    }
    for (const index of [0, 1]) await batch(index, Math.max(50, Math.round(work.count / 3)));
    for (let pair = 0; pair < rounds; pair++) {
        for (const index of pair % 2 ? [1, 0] : [0, 1]) {
            global.gc?.();
            batches[index].push(await batch(index, work.count));
        }
    }
    console.log(JSON.stringify({
        name: work.name, count: work.count, bytes: Buffer.byteLength(expected), sha256: hash(expected), batches,
        medians: batches.map(batch => ({ wall: median(batch.map(sample => sample.wall)), cpu: median(batch.map(sample => sample.cpu)) }))
    }));
}
