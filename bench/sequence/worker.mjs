import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { sequenceReport } from './report.mjs';

const [root, mode, paused] = process.argv.slice(2);
const installed = join(root, 'node_modules/lume-ssr');
const api = await import(pathToFileURL(join(installed, 'src/index.js')));
const report = await import(pathToFileURL(join(installed, 'examples/ordered-report/report.mjs')));
const { createCursor } = await import(pathToFileURL(join(installed, 'examples/ordered-report/fixture.mjs')));
const stream = cursor => mode === 'sequence' ? sequenceReport(api, report, cursor.openRows) : report.orderedReport(cursor.openRows);
await new Response(stream(createCursor({count:1000}))).arrayBuffer();
globalThis.gc?.();
const cursor = createCursor({count:50000});
const start = performance.now(), cpu = process.cpuUsage();
const reader = stream(cursor).getReader(), hash = createHash('sha256');
let bytes = 0, chunks = 0, heap = 0, shellMs, firstRowMs;
assert.equal(cursor.stats.opened,0);
while (true) {
    const result = await reader.read();
    if (result.done) break;
    chunks++;
    if (chunks === 1) { shellMs = performance.now()-start; assert.equal(cursor.stats.requested,0); }
    if (chunks === 2) firstRowMs = performance.now()-start;
    bytes += result.value.length;
    hash.update(result.value);
    if (chunks % 1000 === 0) {
        heap = Math.max(heap,process.memoryUsage().heapUsed);
        if (paused === 'paused' && chunks % 10000 === 0) {
            const expected = cursor.stats.requested;
            await delay(10);
            assert.equal(cursor.stats.requested,expected);
        }
    }
}
const duration = performance.now()-start;
const digest = hash.digest('hex');
assert.equal(bytes,5037842); assert.equal(chunks,50002);
assert.equal(digest,'d7bf048d4a5c347d7d8e8358a0b58b5f5a033efee8111e0b98972c21a851124e');
assert.deepEqual(cursor.stats,{opened:1,requested:50000,yielded:50000,released:1,aborted:0});
console.log(JSON.stringify({mode,paused,wallMs:duration,shellMs,firstRowMs,cpu:process.cpuUsage(cpu),
    samplePeakHeapBytes:heap,maxRSSKiB:process.resourceUsage().maxRSS,bytes,chunks,digest,stats:cursor.stats}));
