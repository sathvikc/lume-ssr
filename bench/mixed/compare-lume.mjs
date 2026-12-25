import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { render, workloads, variants, pagesPerBatch } from './build/workloads.js';

const [baseline, candidate, receipt, orderArg] = process.argv.slice(2);
const expected = JSON.parse(readFileSync(receipt, 'utf8')).lume;
const imports = {};
for (const [name, path] of Object.entries({ baseline, candidate })) {
    const { h, renderToString } = await import(pathToFileURL(path));
    imports[name] = { factory: {
        el: (tag, props, ...children) => h(tag, props, ...children),
        text: (tag, props, value) => h(tag, props, value)
    }, finish: renderToString };
}
const outcome = {};
for (const workload of workloads) {
    const execute = (name, i) => imports[name].finish(render(imports[name].factory, workload, i % variants));
    for (const name of Object.keys(imports)) for (let variant = 0; variant < variants; variant++)
        assert.equal(createHash('sha256').update(execute(name, variant)).digest('hex'), expected[workload][variant].sha256);
    const pairs = [], count = pagesPerBatch[workload];
    for (let pair = 0; pair < 7; pair++) {
        const order = (pair + Number(orderArg === 'reverse')) % 2 ? ['candidate', 'baseline'] : ['baseline', 'candidate'];
        const sample = { order };
        for (const name of order) {
            let warm = 0, bytes = 0;
            for (let i = 0; i < 200; i++) warm += Buffer.byteLength(execute(name, i));
            const cpuStart = process.cpuUsage(), start = performance.now();
            for (let i = 0; i < count; i++) bytes += Buffer.byteLength(execute(name, i));
            const wallMicros = (performance.now() - start) * 1000 / count, cpu = process.cpuUsage(cpuStart);
            assert.equal(bytes, warm * count / 200);
            sample[name] = { wallMicros, cpuMicros: (cpu.user + cpu.system) / count };
        }
        pairs.push(sample);
    }
    outcome[workload] = pairs;
}
console.log(JSON.stringify({ reverse: orderArg === 'reverse', outcome }));
