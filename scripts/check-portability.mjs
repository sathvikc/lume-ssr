// Run from the repository root using Node and npm. Both target runtimes must
// be installed; pass executable paths or "-" to skip one of them.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const [bun = 'bun', deno = 'deno', ...flags] = process.argv.slice(2);
if (flags.some(flag => flag !== '--deno-no-legacy-abort') || flags.length > 1) {
    throw new Error('Unknown portability option');
}
if (deno === '-' && flags.length) throw new Error('The Deno abort option requires Deno');
if (bun === '-' && deno === '-') throw new Error('Supply at least one runtime');
const cwd = mkdtempSync(join(tmpdir(), 'lume-portability-'));
const run = (command, args, stdio = 'inherit') => execFileSync(command, args, {
    cwd, stdio, encoding: 'utf8', timeout: 30000,
    env: { ...process.env, DENO_DIR: join(cwd, 'deno-cache'), BUN_INSTALL_CACHE_DIR: join(cwd, 'bun-cache') }
});
try {
    const [{ filename }] = JSON.parse(execFileSync('npm', [
        'pack', '--json', '--pack-destination', cwd
    ], { encoding: 'utf8', timeout: 30000 }));
    writeFileSync(join(cwd, 'package.json'), '{"private":true,"type":"module"}');
    run('npm', ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund',
        '--cache', join(cwd, 'npm-cache'), './' + filename]);
    const lock = JSON.parse(readFileSync(join(cwd, 'package-lock.json')));
    assert.deepEqual(Object.keys(lock.packages), ['', 'node_modules/lume-ssr']);
    copyFileSync('examples/standalone.mjs', join(cwd, 'standalone.mjs'));
    for (const file of ['stream.mjs', 'page.tsx', 'subpaths.ts', 'direct.ts', 'classic.tsx', 'portability.mjs']) {
        copyFileSync('scripts/consumer/' + file, join(cwd, file));
    }
    const check = (runtime, args) => {
        const html = run(runtime, [...args, 'standalone.mjs'], 'pipe');
        assert.match(html, /Tea &amp; coffee/);
        assert.match(html, /&lt;Seasonal&gt;/);
        assert.doesNotMatch(html, /<script|\[object Promise\]/);
        run(runtime, [...args, 'stream.mjs']);
    };
    const config = (jsx, denoConfig) => {
        const compilerOptions = jsx === 'react'
            ? { jsx, jsxFactory: 'h', jsxFragmentFactory: 'Fragment', strict: true }
            : { jsx, jsxImportSource: 'lume-ssr', strict: true };
        return denoConfig
            ? { compilerOptions, nodeModulesDir: 'manual' }
            : { compilerOptions: { ...compilerOptions, target: 'ES2022', module: 'NodeNext' } };
    };

    if (bun !== '-') {
        run(bun, ['--version']);
        const args = ['run', '--no-install'];
        check(bun, args);
        for (const jsx of ['react-jsx', 'react-jsxdev']) {
            writeFileSync(join(cwd, 'tsconfig.json'), JSON.stringify(config(jsx, false)));
            run(bun, [...args, 'page.tsx']);
        }
        writeFileSync(join(cwd, 'tsconfig.json'), JSON.stringify(config('react', false)));
        for (const fixture of ['classic.tsx', 'subpaths.ts', 'direct.ts']) {
            run(bun, [...args, fixture]);
        }
        run(bun, [...args, 'portability.mjs']);
        console.log(filename, 'passed Bun ESM, native TSX and HTTP');
    }
    if (deno !== '-') {
        run(deno, ['--version']);
        const args = ['run', '--cached-only', '--node-modules-dir=manual'];
        check(deno, args);
        for (const jsx of ['react-jsx', 'react-jsxdev']) {
            writeFileSync(join(cwd, 'deno.json'), JSON.stringify(config(jsx, true)));
            run(deno, ['check', '--cached-only', 'page.tsx']);
            run(deno, [...args, 'page.tsx']);
        }
        writeFileSync(join(cwd, 'deno.json'), JSON.stringify(config('react', true)));
        for (const fixture of ['classic.tsx', 'subpaths.ts', 'direct.ts']) {
            run(deno, ['check', '--cached-only', fixture]);
            run(deno, [...args, fixture]);
        }
        run(deno, [...args, '--allow-net=127.0.0.1', 'portability.mjs']);
        if (flags.includes('--deno-no-legacy-abort')) {
            run(deno, [...args, '--unstable-no-legacy-abort', '--allow-net=127.0.0.1', 'portability.mjs']);
        }
        console.log(filename, 'passed Deno ESM, checked native TSX and HTTP');
    }
} finally {
    rmSync(cwd, { recursive: true, force: true });
}
