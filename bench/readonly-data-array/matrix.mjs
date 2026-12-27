import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [consumerPath, toolsPath, phase] = process.argv.slice(2);
assert.ok(phase === 'baseline' || phase === 'candidate');
const consumer = resolve(consumerPath);
const tools = resolve(toolsPath, 'node_modules');
const fixture = readFileSync(new URL('consumer.tsx', import.meta.url), 'utf8');
const expectedNegativeLines = fixture.split('\n').flatMap((line, index) =>
    line.includes('@ts-expect-error') ? [index + 2] : []);
const raw = fixture.replaceAll('@ts-expect-error', 'expected compile error');
writeFileSync(resolve(consumer, 'consumer.tsx'), fixture);
writeFileSync(resolve(consumer, 'negative.tsx'), raw);
const metadata = JSON.parse(readFileSync(resolve(consumer, 'node_modules/lume-ssr/package.json')));
const hosts = [resolve(tools, 'node-linux-x64/bin/node'), process.execPath];
const compilerPaths = ['typescript', 'typescript59'].map(name => resolve(tools, name, 'bin/tsc'));
let first;
const result = { version: metadata.version, phase, cases: [], traces: [] };
for (const compiler of compilerPaths) {
    const version = execFileSync(process.execPath, [compiler, '--version'], {encoding:'utf8'}).trim();
    for (const [mod, resolution] of [['NodeNext','NodeNext'], ['ESNext','Bundler']]) {
        for (const jsx of ['react', 'react-jsx', 'react-jsxdev']) {
            const options = ['--strict', '--module', mod, '--moduleResolution', resolution, '--target', 'ES2022', '--jsx', jsx,
                ...(jsx === 'react' ? ['--jsxFactory','h'] : ['--jsxImportSource','lume-ssr'])];
            const compile = file => {
                const run = spawnSync(process.execPath, [compiler, ...options, file], { cwd: consumer, encoding: 'utf8' });
                assert.ok(run.status === 0 || run.status === 2, run.stderr);
                return { status: run.status, diagnostics: run.stdout.trim() };
            };
            const accepted = compile('consumer.tsx');
            if (phase === 'candidate') assert.equal(accepted.status, 0, accepted.diagnostics);
            else { assert.equal(accepted.status, 2); assert.match(accepted.diagnostics, /readonly/); }
            const refused = compile('negative.tsx');
            assert.equal(refused.status, 2);
            const negativeLines = [...refused.diagnostics.matchAll(/^negative\.tsx\((\d+),\d+\): error TS\d+/gm)].map(m=>Number(m[1]));
            assert.ok(expectedNegativeLines.every(n=>negativeLines.includes(n)), refused.diagnostics);
            if (phase === 'candidate') assert.deepEqual([...new Set(negativeLines)], expectedNegativeLines);
            const hostsOutput = hosts.map(node=>{
                const output = execFileSync(node, ['--unhandled-rejections=strict', 'consumer.js'], {cwd:consumer, encoding:'utf8'}).trim();
                if (!first) first = output;
                assert.equal(output, first);
                return {node:execFileSync(node,['--version'],{encoding:'utf8'}).trim(), output:JSON.parse(output)};
            });
            const trace = {accepted,refused,hostsOutput};
            let traceIndex = result.traces.findIndex(t=>JSON.stringify(t) === JSON.stringify(trace));
            if (traceIndex === -1) traceIndex = result.traces.push(trace) - 1;
            result.cases.push({compiler:version,resolution,jsx,trace:traceIndex});
        }
    }
}
console.log(JSON.stringify(result, null, 2));
