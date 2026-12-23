// Run from the repository root. Supply a tsc binary path if it is not on PATH.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const cwd = mkdtempSync(join(tmpdir(), 'lume-consumer-'));
const run = (command, args) => execFileSync(command, args, { cwd, stdio: 'inherit' });
try {
    const packed = execFileSync('npm', ['pack', '--json', '--pack-destination', cwd]);
    const [{ filename, files }] = JSON.parse(packed);
    const paths = new Set(files.map(({ path }) => path));
    const packageRoot = 'node_modules/lume-ssr';
    const docs = ['README.md', 'SECURITY.md', 'CHANGELOG.md',
        'docs/api-reference.md', 'docs/extending.md', 'docs/client-hydration.md',
        'docs/portability.md', 'examples/inventory/README.md',
        'examples/standalone.mjs', 'examples/inventory/app.mjs', 'examples/inventory/server.mjs'];
    for (const path of docs) assert.ok(paths.has(path), 'Missing packaged resource: ' + path);
    assert.ok([...paths].every(path => path.startsWith('src/') || path.startsWith('types/') ||
        docs.includes(path) || path === 'package.json' || path === 'LICENSE'),
        'Unexpected package contents');
    writeFileSync(join(cwd, 'package.json'), '{"private":true,"type":"module"}');
    run('npm', ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', './' + filename]);
    const lock = JSON.parse(readFileSync(join(cwd, 'package-lock.json')));
    assert.deepEqual(Object.keys(lock.packages), ['', packageRoot]);
    const metadata = JSON.parse(readFileSync(join(cwd, packageRoot, 'package.json')));
    assert.equal(Object.keys(metadata.exports).length, 6);
    for (const { types, default: source } of Object.values(metadata.exports)) {
        assert.ok(types && paths.has(types.slice(2)), 'Missing declaration: ' + types);
        assert.ok(source && paths.has(source.slice(2)), 'Missing source: ' + source);
    }
    // Registry README links stay on the active prerelease branch. Check all
    // relative links within bundled Markdown against the installed contents.
    const online = 'https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/';
    for (const file of docs.filter(file => file.endsWith('.md'))) {
        const markdown = readFileSync(join(cwd, packageRoot, file), 'utf8');
        for (const [, href] of markdown.matchAll(/\]\(([^)]+)\)/g)) {
            const target = href.split('#')[0];
            if (target.startsWith(online)) {
                assert.ok(readFileSync(target.slice(online.length)).length, 'Missing online source: ' + target);
            } else if (target && !/^[a-z]+:/i.test(target)) {
                const path = posix.normalize(posix.join(posix.dirname(file), target));
                assert.ok(paths.has(path), 'Broken bundled link: ' + file + ' -> ' + target);
            }
        }
    }
    const bundledExample = execFileSync(process.execPath, [join(packageRoot, 'examples/standalone.mjs')],
        { cwd, encoding: 'utf8' });
    assert.match(bundledExample, /&lt;Seasonal&gt;/);
    assert.doesNotMatch(bundledExample, /<script|\[object Promise\]/);
    const { startInventoryServer } = await import(pathToFileURL(
        join(cwd, packageRoot, 'examples/inventory/server.mjs')).href);
    const { server, origin } = await startInventoryServer();
    try {
        const home = await fetch(origin);
        assert.equal(home.status, 200);
        assert.match(await home.text(), /Tea &amp; coffee/);
    } finally {
        server.closeAllConnections();
        await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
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
    copyFileSync('scripts/consumer/subpaths.ts', join(cwd, 'subpaths.ts'));
    copyFileSync('scripts/consumer/classic.tsx', join(cwd, 'classic.tsx'));
    for (const resolution of [
        ['--module', 'NodeNext', '--moduleResolution', 'NodeNext'],
        ['--module', 'ESNext', '--moduleResolution', 'Bundler']
    ]) {
        for (const jsx of ['react-jsx', 'react-jsxdev']) {
            run(process.argv[2] || 'tsc', ['--strict', ...resolution, '--target', 'ES2022',
                '--jsx', jsx, '--jsxImportSource', 'lume-ssr', 'page.tsx', 'subpaths.ts']);
            run(process.execPath, ['page.js']);
            run(process.execPath, ['subpaths.js']);
        }
        run(process.argv[2] || 'tsc', ['--strict', ...resolution, '--target', 'ES2022',
            '--jsx', 'react', '--jsxFactory', 'h', '--jsxFragmentFactory', 'Fragment', 'classic.tsx']);
        run(process.execPath, ['classic.js']);
    }
    console.log(filename, 'passed packed resources, ESM and all six typed exports; production, development and classic TSX (NodeNext and Bundler)');
} finally {
    rmSync(cwd, { recursive: true, force: true });
}
