import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpus, availableParallelism, totalmem, platform, arch, release } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { engines } from './adapters.mjs';
import { workloads } from './build/workloads.js';

const [receiptsArg, outputArg, packPath] = process.argv.slice(2);
assert(receiptsArg && outputArg && packPath, 'Supply semantic receipt, results destination, exact Lume tarball');
const receipts = resolve(receiptsArg), output = resolve(outputArg);
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
let seed = 0x39f1401d;
function random() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; }
function shuffled(values) {
    const result = [...values];
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}
const maybeRead = path => { try { return readFileSync(path, 'utf8').trim(); } catch { return null; } };
const metadata = {
    node: process.version, platform: platform(), arch: arch(), kernel: release(), cpu: cpus()[0]?.model,
    availableParallelism: availableParallelism(), memoryBytes: totalmem(),
    cpuQuota: maybeRead('/sys/fs/cgroup/cpu.max'), memoryLimit: maybeRead('/sys/fs/cgroup/memory.max'),
    affinity: maybeRead('/proc/self/status')?.match(/^Cpus_allowed_list:\s*(.*)$/m)?.[1],
    npm: execFileSync('npm', ['--version'], { encoding: 'utf8' }).trim(),
    seed: '0x39f1401d', packSha256: hash(packPath), receiptsSha256: hash(receipts),
    files: Object.fromEntries(['PROTOCOL.md', 'workloads.ts', 'adapters.mjs', 'validate.mjs',
        'worker.mjs', 'run.mjs', 'package-lock.json'].map(file => [file, hash(file)]))
};
const results = { metadata, rounds: [] };
for (let round = 0; round < 7; round++) {
    const engineOrder = shuffled(engines), workloadOrder = shuffled(workloads);
    const runs = [];
    for (const engine of engineOrder) {
        const child = spawnSync(process.execPath, ['--expose-gc', 'worker.mjs', engine, workloadOrder.join(','), receipts],
            { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' }, timeout: 120000 });
        assert.ifError(child.error); assert.equal(child.status, 0, child.stderr + child.stdout);
        runs.push(JSON.parse(child.stdout));
    }
    results.rounds.push({ round, engineOrder, workloadOrder, runs });
    writeFileSync(output, JSON.stringify(results) + '\n');
    console.log('round', round + 1, engineOrder.join(' '), ';', workloadOrder.join(' '));
}
