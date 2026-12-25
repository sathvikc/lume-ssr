// Post-primary sensitivity only: assess avoidable adapter copy overhead
// without changing the frozen five-engine ranking or any expected output.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { createElement } from '@kitajs/html';
import { load } from './adapters.mjs';
import { render, workloads, variants, pagesPerBatch } from './build/workloads.js';

const [receipt, reverse] = process.argv.slice(2);
const expected = JSON.parse(readFileSync(receipt, 'utf8')).kita;
const original = (await load('kita')).factory;
function attrs(props) {
    if (!props) return null;
    let result = props;
    for (const key in props) {
        const value = props[key];
        if (typeof value === 'string' && value.includes('&')) {
            if (result === props) result = { ...props };
            result[key] = value.replaceAll('&', '&amp;');
        }
    }
    return result;
}
const minimalCopy = {
    el: (tag, props, ...children) => createElement(tag, attrs(props), ...children),
    text: (tag, props, value) => createElement(tag, { ...attrs(props), safe: true }, value)
};
const factories = { original, minimalCopy };
const output = {};
for (const workload of workloads) {
    for (const factory of Object.values(factories)) {
        for (let variant = 0; variant < variants; variant++) {
            const html = render(factory, workload, variant);
            assert.equal(createHash('sha256').update(html).digest('hex'), expected[workload][variant].sha256);
        }
    }
    const pairs = [], count = pagesPerBatch[workload];
    for (let round = 0; round < 7; round++) {
        const order = (round + Number(reverse === 'reverse')) % 2 ? ['minimalCopy', 'original'] : ['original', 'minimalCopy'];
        const sample = {};
        for (const name of order) {
            const factory = factories[name];
            const run = i => Buffer.byteLength(render(factory, workload, i % variants));
            let warm = 0, bytes = 0;
            for (let i = 0; i < 200; i++) warm += run(i);
            const start = performance.now();
            for (let i = 0; i < count; i++) bytes += run(i);
            sample[name] = (performance.now() - start) * 1000 / count;
            assert.equal(bytes, warm * count / 200);
        }
        pairs.push({ order, ...sample });
    }
    output[workload] = pairs;
}
console.log(JSON.stringify({ reverse: reverse === 'reverse', results: output }));
