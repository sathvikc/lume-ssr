// Run from the repository root. Supply a tsc binary path if it is not on PATH.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const cwd = mkdtempSync(join(tmpdir(), 'lume-consumer-'));
const run = (command, args) => execFileSync(command, args, { cwd, stdio: 'inherit' });
try {
    const packed = execFileSync('npm', ['pack', '--json', '--pack-destination', cwd]);
    const [{ filename }] = JSON.parse(packed);
    writeFileSync(join(cwd, 'package.json'), '{"private":true,"type":"module"}');
    run('npm', ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', './' + filename]);
    const lock = JSON.parse(readFileSync(join(cwd, 'package-lock.json')));
    assert.deepEqual(Object.keys(lock.packages), ['', 'node_modules/lume-ssr']);
    copyFileSync('examples/standalone.mjs', join(cwd, 'standalone.mjs'));
    const html = execFileSync(process.execPath, ['standalone.mjs'], { cwd, encoding: 'utf8' });
    assert.match(html, /Tea &amp; coffee/);
    assert.match(html, /&lt;Seasonal&gt;/);
    assert.doesNotMatch(html, /<script|\[object Promise\]/);
    copyFileSync('scripts/consumer/stream.mjs', join(cwd, 'stream.mjs'));
    for (const node of [process.execPath, ...process.argv.slice(3)]) {
        run(node, ['--unhandled-rejections=strict', 'stream.mjs']);
    }
    copyFileSync('scripts/consumer/page.tsx', join(cwd, 'page.tsx'));
    for (const jsx of ['react-jsx', 'react-jsxdev']) {
        run(process.argv[2] || 'tsc', ['--strict', '--module', 'NodeNext', '--target', 'ES2022',
            '--jsx', jsx, '--jsxImportSource', 'lume-ssr', 'page.tsx']);
        run(process.execPath, ['page.js']);
    }
    console.log(filename, 'passed ESM and production/development TSX checks');
} finally {
    rmSync(cwd, { recursive: true, force: true });
}
