import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const dir = process.argv[2] ?? 'evidence';
const read = name => readFileSync(dir + '/' + name);
const raw = name => name.endsWith('.gz') ? gunzipSync(read(name)) : read(name);
const json = name => JSON.parse(raw(name));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const checks = json('checks.json');
const quantile = (samples, q) => {
    const values = [...samples].sort((a, b) => a - b);
    const index = (values.length - 1) * q, floor = Math.floor(index);
    return values[floor] + (values[Math.ceil(index)] - values[floor]) * (index - floor);
};
const median = values => quantile(values, 0.5);
const rounded = value => Math.round(value * 100) / 100;
const mib = value => rounded(value / 1024 ** 2);
function comparison(name) {
    const data = json(name);
    assert.equal(data.rounds.length, 7);
    assert.equal(data.metadata.receiptsSha256, hash(raw('checks.json')));
    const engines = {};
    for (const engine of Object.keys(checks)) {
        const runs = data.rounds.map(round => round.runs.find(row => row.engine === engine));
        const measurements = {};
        for (const workload of Object.keys(checks[engine])) {
            const entries = runs.map(row => row.workloads[workload]);
            const roundWall = entries.map(entry => median(entry.batches.map(batch => batch.wallMs * 1000 / batch.count)));
            const roundCpu = entries.map(entry => median(entry.batches.map(batch => batch.cpuMicros / batch.count)));
            const perPage = entries.flatMap(entry => entry.operationMicros);
            const bytes = checks[engine][workload].map(row => row.bytes);
            measurements[workload] = {
                wallMicros: rounded(median(roundWall)),
                roundP10P90Micros: [rounded(quantile(roundWall, 0.1)), rounded(quantile(roundWall, 0.9))],
                roundWallMicros: roundWall.map(rounded),
                cpuMicros: rounded(median(roundCpu)),
                pagesPerSecond: Math.round(1000000 / median(roundWall)),
                perPageP50P95Micros: [rounded(median(perPage)), rounded(quantile(perPage, 0.95))],
                bytes: [Math.min(...bytes), Math.max(...bytes)],
                heapAfterGcMiB: mib(median(entries.map(entry => entry.retained.heapUsed)))
            };
        }
        engines[engine] = {
            importMs: rounded(median(runs.map(row => row.importMs))),
            firstMixedRenderMicros: rounded(median(runs.map(row => row.workloads[row.order[0]].firstMs * 1000))),
            heapAfterImportMiB: mib(median(runs.map(row => row.afterImport.heapUsed))),
            peakRssMiB: rounded(median(runs.map(row => Math.max(...Object.values(row.workloads)
                .map(entry => entry.retained.maxRSSKiB)))) / 1024),
            measurements
        };
    }
    return { rawSha256: hash(raw(name)), metadata: data.metadata, engines };
}
const primary = comparison('primary.json.gz'), corrected = comparison('corrected.json.gz');
for (const [workload, entries] of Object.entries(checks.lume))
    for (const engine of Object.keys(checks)) assert.deepEqual(checks[engine][workload].map(entry => entry.semanticSha256),
        entries.map(entry => entry.semanticSha256));
function tuning(name) {
    const data = json(name);
    return Object.fromEntries(Object.entries(data.outcome).map(([workload, pairs]) => [
        workload, ['baseline', 'candidate'].map(key => rounded(median(pairs.map(pair => pair[key].wallMicros))))
    ]));
}
function kita(name) {
    const data = json(name);
    return Object.fromEntries(Object.entries(data.results).map(([workload, pairs]) => [
        workload, ['original', 'minimalCopy'].map(key => rounded(median(pairs.map(pair => pair[key]))))
    ]));
}
console.log(JSON.stringify({ primary, corrected, semanticCases: 160, profile: json('profile-summary.json'),
    kitaSensitivity: [kita('kita-sensitivity1.json'), kita('kita-sensitivity2.json')],
    lumeTuning: Object.fromEntries(['aa-same', 'aa-duplicate', 'prefix1', 'prefix2'].map(name => [name, tuning('lume-' + name + '.json')]))
}, null, 2));
