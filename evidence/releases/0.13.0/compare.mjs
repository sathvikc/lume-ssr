import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';

const [baselineArchive, candidateArchive, compiler54, compiler59, fixture, contract, workspace] =
    process.argv.slice(2).map(path => resolve(path));
mkdirSync(workspace, { recursive: true });
writeFileSync(join(workspace, 'package.json'), '{"private":true,"type":"module"}\n');
copyFileSync(fixture, join(workspace, 'thenable-components.tsx'));
copyFileSync(contract, join(workspace, 'thenable-components-contract.tsx'));
const run = (exe, args) => spawnSync(exe, args, { cwd: workspace, encoding: 'utf8', timeout: 60000 });
const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex');
function install(archive) {
    const result = run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', archive]);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(readFileSync(join(workspace, 'node_modules/lume-ssr/package.json'), 'utf8')).version;
}
function check(compiler, resolution, mode, side) {
    const version = run(compiler, ['--version']).stdout.trim();
    const id = [version.split(' ')[1], resolution, mode].join('-');
    const output = join(workspace, 'emitted', side, id);
    mkdirSync(output, { recursive: true });
    const module = resolution === 'NodeNext' ? 'NodeNext' : 'ESNext';
    const jsxFlags = mode === 'react'
        ? ['--jsx', mode, '--jsxFactory', 'h', '--jsxFragmentFactory', 'Fragment']
        : ['--jsx', mode, '--jsxImportSource', 'lume-ssr'];
    const args = ['--strict', '--target', 'ES2022', '--module', module, '--moduleResolution', resolution,
        ...jsxFlags, '--outDir', output, 'thenable-components.tsx'];
    if (side === 'candidate') args.push('thenable-components-contract.tsx');
    const compilation = run(compiler, args);
    const errors = compilation.stdout.split('\n').filter(line => /error TS\d+/.test(line));
    const emitted = join(output, 'thenable-components.js');
    const execution = run(process.execPath, [emitted]);
    assert.equal(execution.status, 0, execution.stderr);
    const receipt = {
        version, status: compilation.status, errors,
        emittedSha256: sha(emitted), runtime: JSON.parse(execution.stdout)
    };
    if (side === 'candidate') {
        assert.equal(compilation.status, 0, compilation.stdout + compilation.stderr);
        const contractResult = run(process.execPath, [join(output, 'thenable-components-contract.js')]);
        assert.equal(contractResult.status, 0, contractResult.stderr);
        receipt.contract = contractResult.stdout.trim();
    } else {
        assert.equal(compilation.status, 2);
        assert.equal(errors.length, 15);
    }
    return [id, receipt];
}
const results = {};
const installedBaseline = install(baselineArchive);
for (const compiler of [compiler54, compiler59]) {
    for (const resolution of ['NodeNext', 'Bundler']) {
        for (const mode of ['react-jsx', 'react-jsxdev', 'react']) {
            const [id, receipt] = check(compiler, resolution, mode, 'baseline');
            results[id] = { baseline: receipt };
        }
    }
}
const installedCandidate = install(candidateArchive);
for (const compiler of [compiler54, compiler59]) {
    for (const resolution of ['NodeNext', 'Bundler']) {
        for (const mode of ['react-jsx', 'react-jsxdev', 'react']) {
            const [id, receipt] = check(compiler, resolution, mode, 'candidate');
            assert.equal(receipt.emittedSha256, results[id].baseline.emittedSha256, id);
            assert.deepEqual(receipt.runtime, results[id].baseline.runtime, id);
            results[id].candidate = receipt;
        }
    }
}
console.log(JSON.stringify({
    node: process.version, installedBaseline, installedCandidate,
    fixtureSha256: sha(join(workspace, 'thenable-components.tsx')),
    contractSha256: sha(join(workspace, 'thenable-components-contract.tsx')),
    baselineArchiveSha256: sha(baselineArchive), candidateArchiveSha256: sha(candidateArchive),
    results
}, null, 2));
