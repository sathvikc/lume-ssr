// Run from the repository root with external Playwright Core and browser paths.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const [playwright = 'playwright-core', browser] = process.argv.slice(2);
const cwd = mkdtempSync(join(tmpdir(), 'lume-html-'));
const run = (command, args) => execFileSync(command, args, {
    cwd, stdio: 'inherit', timeout: 60000
});
try {
    const [{ filename }] = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', cwd],
        { encoding: 'utf8', timeout: 30000 }));
    writeFileSync(join(cwd, 'package.json'), '{"private":true,"type":"module"}');
    run('npm', ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund',
        '--cache', join(cwd, 'npm-cache'), './' + filename]);
    const lock = JSON.parse(readFileSync(join(cwd, 'package-lock.json')));
    assert.deepEqual(Object.keys(lock.packages), ['', 'node_modules/lume-ssr']);
    copyFileSync('scripts/consumer/html-browser.mjs', join(cwd, 'html-browser.mjs'));
    run(process.execPath, ['html-browser.mjs', playwright, ...(browser ? [browser] : [])]);
    console.log(filename, 'passed HTML parsing checks');
} finally {
    rmSync(cwd, { recursive: true, force: true });
}
