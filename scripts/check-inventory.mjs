// Run from the repository root. Browser tooling and optional runtimes are supplied externally.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const [playwright = 'playwright-core', browser, bun = '-', deno = '-'] = process.argv.slice(2);
const cwd = mkdtempSync(join(tmpdir(), 'lume-inventory-'));
const run = (command, args) => execFileSync(command, args, {
    cwd, stdio: 'inherit', timeout: 60000,
    env: { ...process.env, DENO_DIR: join(cwd, 'deno-cache'), BUN_INSTALL_CACHE_DIR: join(cwd, 'bun-cache') }
});
try {
    const [{ filename }] = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', cwd],
        { encoding: 'utf8', timeout: 30000 }));
    writeFileSync(join(cwd, 'package.json'), '{"private":true,"type":"module"}');
    run('npm', ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund',
        '--cache', join(cwd, 'npm-cache'), './' + filename]);
    const lock = JSON.parse(readFileSync(join(cwd, 'package-lock.json')));
    assert.deepEqual(Object.keys(lock.packages), ['', 'node_modules/lume-ssr']);
    for (const file of ['app.mjs', 'server.mjs']) copyFileSync('examples/inventory/' + file, join(cwd, file));
    for (const file of ['inventory-http.mjs', 'inventory-browser.mjs']) {
        copyFileSync('scripts/consumer/' + file, join(cwd, file));
    }
    run(process.execPath, ['--unhandled-rejections=strict', 'inventory-http.mjs']);
    if (bun !== '-') run(bun, ['run', '--no-install', 'inventory-http.mjs']);
    if (deno !== '-') run(deno, ['run', '--cached-only', '--node-modules-dir=manual', 'inventory-http.mjs']);
    if (browser !== '-') run(process.execPath, [
        'inventory-browser.mjs', playwright, ...(browser ? [browser] : [])
    ]);
    console.log(filename, 'passed inventory consumer checks');
} finally {
    rmSync(cwd, { recursive: true, force: true });
}
