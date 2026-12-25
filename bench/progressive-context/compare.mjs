import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';

const versions = await Promise.all(process.argv.slice(2).map(path => import(pathToFileURL(path))));
assert.equal(versions.length, 2, 'Supply baseline and candidate entry paths');
const rows = Array.from({ length: 100 }, (_, index) => ['Item <' + index + '>', String(index), 'Ready & safe']);
function render({ h, Suspense, renderToStream }) {
    return new Response(renderToStream(() => h('main', null,
        h(Suspense, { fallback: h('p', null, 'Waiting') }, Promise.resolve(h('p', null, 'Ready'))),
        h('table', null, h('tbody', null, rows.map(row => h('tr', null, row.map(cell => h('td', null, cell)))))),
        h('select', null, h('option', { selected: true }, 'One')),
        h('textarea', null, '\nA & B')))).text();
}
const expected = await render(versions[0]);
assert.equal(await render(versions[1]), expected);
const samples = [[], []];
for (const version of versions) for (let i = 0; i < 100; i++) await render(version);
for (let round = 0; round < 6; round++) {
    for (const index of round % 2 ? [1, 0] : [0, 1]) {
        const start = performance.now();
        for (let i = 0; i < 350; i++) await render(versions[index]);
        samples[index].push(Math.round(350000 / (performance.now() - start)));
    }
    console.log(samples[0].at(-1), samples[1].at(-1));
}
const medians = samples.map(sample => {
    const sorted = sample.toSorted((a, b) => a - b);
    return (sorted[2] + sorted[3]) / 2;
});
console.log('Median responses/s:', ...medians, 'decoded bytes:', Buffer.byteLength(expected));
