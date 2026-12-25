import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import { load } from './adapters.mjs';
import { render, pagesPerBatch, variants, workloads } from './build/workloads.js';

const [engine, orderArg, receipts] = process.argv.slice(2);
const order = orderArg.split(',');
assert.deepEqual([...order].sort(), [...workloads].sort());
assert(global.gc, 'Supply --expose-gc');
const checks = JSON.parse(readFileSync(receipts, 'utf8'))[engine];
const digest = value => createHash('sha256').update(value).digest('hex');
function memory() {
    const { rss, heapUsed, external } = process.memoryUsage();
    return { rss, heapUsed, external, maxRSSKiB: process.resourceUsage().maxRSS };
}
global.gc();
const beforeImport = memory();
const startImport = performance.now();
const adapter = await load(engine);
const importMs = performance.now() - startImport;
global.gc();
const afterImport = memory();
const result = { engine, order, importMs, beforeImport, afterImport, workloads: {} };
for (const workload of order) {
    const run = variant => adapter.finish(render(adapter.factory, workload, variant));
    const startFirst = performance.now();
    const first = run(0);
    const firstMs = performance.now() - startFirst;
    assert.equal(typeof first, 'string');
    assert.equal(digest(first), checks[workload][0].sha256);
    for (let variant = 1; variant < variants; variant++) assert.equal(digest(run(variant)), checks[workload][variant].sha256);
    const length = i => Buffer.byteLength(run(i % variants));
    let warmSink = 0;
    for (let i = 0; i < 200; i++) warmSink += length(i);
    const batches = [], count = pagesPerBatch[workload];
    const expectedBytes = checks[workload].reduce((sum, value) => sum + value.bytes, 0) * count / variants;
    for (let batch = 0; batch < 5; batch++) {
        let bytes = 0;
        const cpuStart = process.cpuUsage(), start = performance.now();
        for (let i = 0; i < count; i++) bytes += length(i);
        const wallMs = performance.now() - start, cpu = process.cpuUsage(cpuStart);
        assert.equal(bytes, expectedBytes);
        batches.push({ wallMs, cpuMicros: cpu.user + cpu.system, count, bytes });
    }
    const operationMicros = [];
    let operationBytes = 0;
    for (let i = 0; i < 200; i++) {
        const start = performance.now();
        operationBytes += length(i);
        operationMicros.push(Math.round((performance.now() - start) * 10000) / 10);
    }
    assert.equal(operationBytes, warmSink);
    for (let variant = 0; variant < variants; variant++) assert.equal(digest(run(variant)), checks[workload][variant].sha256);
    global.gc();
    result.workloads[workload] = { firstMs, batches, operationMicros, retained: memory() };
}
console.log(JSON.stringify(result));
