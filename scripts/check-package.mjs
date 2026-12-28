// Run from the repository root. Supply a tsc binary path if it is not on PATH.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
        'docs/README.md', 'docs/api-reference.md', 'docs/api-elements.md', 'docs/api-rendering.md',
        'docs/api-streams.md', 'docs/api-utilities.md', 'docs/extending.md', 'docs/client-hydration.md',
        'docs/portability.md', 'examples/inventory/README.md',
        'examples/standalone.mjs', 'examples/inventory/app.mjs', 'examples/inventory/server.mjs'];
    const adoption = ["README.md", "view.tsx", "tsconfig.json", "loader.mjs", "controller.mjs", "lume.mjs", "json-dom.mjs", "fragment.mjs", "fixtures.mjs", "server.mjs"];
    docs.push(...adoption.map(file => 'examples/selective-enhancement/' + file));
    const report = ['README.md', 'report.mjs', 'fixture.mjs', 'server.mjs'];
    docs.push(...report.map(file => 'examples/ordered-report/' + file));
    docs.push(...['README.md', 'server.mjs', 'verify.mjs'].map(file => 'examples/sqlite-list/' + file));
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
    assert.match(bundledExample, /<html lang="en" data-theme="light">/);
    assert.match(bundledExample, /<body class="inventory">/);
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
    const adoptionDir = join(cwd, 'cart-demo');
    mkdirSync(adoptionDir);
    for (const file of adoption) copyFileSync(join(cwd, packageRoot,
        'examples/selective-enhancement', file), join(adoptionDir, file));
    run(process.argv[2] || 'tsc', ['-p', 'cart-demo/tsconfig.json']);
    const { startDemo } = await import(pathToFileURL(join(adoptionDir, 'server.mjs')).href);
    const demo = await startDemo();
    try {
        const shell = await fetch(demo.origin);
        assert.match(shell.headers.get('cache-control'), /public/);
        assert.match(await shell.text(), /View the cart/);
        assert.doesNotMatch(await (await fetch(demo.origin + '/static')).text(), /<script/);
        const cart = await fetch(demo.origin + '/cart?q=gloves', { headers: { cookie: 'demo_cart=a' } });
        assert.equal(cart.status, 200);
        assert.match(cart.headers.get('cache-control'), /private, no-store/);
        assert.match(await cart.text(), /Protective gloves/);
        assert.equal((await fetch(demo.origin + '/api/cart')).status, 401);
    } finally {
        await demo.close();
    }
    const reportRoot = join(cwd, packageRoot, 'examples/ordered-report');
    const { bufferedReport, orderedReport, shell } = await import(pathToFileURL(join(reportRoot, 'report.mjs')).href);
    const { createCursor } = await import(pathToFileURL(join(reportRoot, 'fixture.mjs')).href);
    const cursor = createCursor({ count: 10 });
    const reader = orderedReport(cursor.openRows).getReader();
    assert.equal(cursor.stats.opened, 0);
    assert.equal(new TextDecoder().decode((await reader.read()).value), shell);
    assert.equal(cursor.stats.requested, 0);
    await reader.read();
    assert.equal(cursor.stats.requested, 1);
    await reader.cancel();
    assert.equal(cursor.stats.released, 1);
    const ordered = await new Response(orderedReport(createCursor({ count: 3 }).openRows)).text();
    assert.equal(ordered, await bufferedReport(createCursor({ count: 3 }).openRows));
    assert.doesNotMatch(ordered, /<script|<img|data-lume-boundary/);
    const { startReportServer } = await import(pathToFileURL(join(reportRoot, 'server.mjs')).href);
    const reportServer = await startReportServer();
    try {
        const response = await fetch(reportServer.origin + '/?count=3&delay=0');
        assert.equal(response.status, 200);
        assert.equal(await response.text(), ordered);
        assert.equal((await fetch(reportServer.origin + '/?before=1')).status, 503);
    } finally {
        await reportServer.close();
    }
    const [major, minor] = process.versions.node.split('.').map(Number);
    if (major > 22 || (major === 22 && minor >= 13)) {
        run(process.execPath, ['--unhandled-rejections=strict', join(packageRoot, 'examples/sqlite-list/verify.mjs')]);
    }
    copyFileSync('examples/standalone.mjs', join(cwd, 'standalone.mjs'));
    const html = execFileSync(process.execPath, ['standalone.mjs'], { cwd, encoding: 'utf8' });
    assert.match(html, /Tea &amp; coffee/);
    assert.match(html, /&lt;Seasonal&gt;/);
    assert.doesNotMatch(html, /<script|\[object Promise\]/);
    copyFileSync('scripts/consumer/stream.mjs', join(cwd, 'stream.mjs'));
    copyFileSync('scripts/consumer/sequence-edge.mjs', join(cwd, 'sequence-edge.mjs'));
    copyFileSync('scripts/consumer/plugin-failure.mjs', join(cwd, 'plugin-failure.mjs'));
    for (const node of [process.execPath, ...process.argv.slice(3)]) {
        run(node, ['--unhandled-rejections=strict', 'stream.mjs']);
        run(node, ['--unhandled-rejections=strict', 'sequence-edge.mjs']);
        run(node, ['--unhandled-rejections=strict', 'plugin-failure.mjs']);
    }
    copyFileSync('scripts/consumer/page.tsx', join(cwd, 'page.tsx'));
    copyFileSync('scripts/consumer/subpaths.ts', join(cwd, 'subpaths.ts'));
    copyFileSync('scripts/consumer/direct.ts', join(cwd, 'direct.ts'));
    copyFileSync('scripts/consumer/classic.tsx', join(cwd, 'classic.tsx'));
    copyFileSync('scripts/consumer/options.ts', join(cwd, 'options.ts'));
    copyFileSync('scripts/consumer/sequence.tsx', join(cwd, 'sequence.tsx'));
    copyFileSync('scripts/consumer/jsx-children.tsx', join(cwd, 'jsx-children.tsx'));
    copyFileSync('scripts/consumer/key-auto.tsx', join(cwd, 'key-auto.tsx'));
    copyFileSync('scripts/consumer/native-boolean.tsx', join(cwd, 'native-boolean.tsx'));
    copyFileSync('scripts/consumer/a11y-attributes.tsx', join(cwd, 'a11y-attributes.tsx'));
    copyFileSync('scripts/consumer/a11y-attributes-check.mjs', join(cwd, 'a11y-attributes-check.mjs'));
    copyFileSync('scripts/consumer/generic-components.tsx', join(cwd, 'generic-components.tsx'));
    copyFileSync('scripts/consumer/thenable-components.tsx', join(cwd, 'thenable-components.tsx'));
    copyFileSync('scripts/consumer/thenable-components-contract.tsx', join(cwd, 'thenable-components-contract.tsx'));
    copyFileSync('bench/readonly-data-array/consumer.tsx', join(cwd, 'readonly-data-array.tsx'));
    copyFileSync('bench/readonly-children/probe.tsx', join(cwd, 'readonly-children.tsx'));
    copyFileSync('bench/readonly-children/negative.tsx', join(cwd, 'readonly-negative.tsx'));
    copyFileSync('bench/readonly-children/annotated.tsx', join(cwd, 'readonly-annotated.tsx'));
    copyFileSync('bench/readonly-children/read-side-migration.ts', join(cwd, 'readonly-migration.ts'));
    for (const name of ['unsafe', 'controls', 'conservative', 'array-thenable']) {
        copyFileSync('bench/readonly-children/shape/' + name + '.tsx', join(cwd, 'readonly-shape-' + name + '.tsx'));
    }
    copyFileSync('scripts/consumer/cssom-style.tsx', join(cwd, 'cssom-style.tsx'));
    copyFileSync('scripts/consumer/cssom-style-check.mjs', join(cwd, 'cssom-style-check.mjs'));
    for (const resolution of [
        ['--module', 'NodeNext', '--moduleResolution', 'NodeNext'],
        ['--module', 'ESNext', '--moduleResolution', 'Bundler']
    ]) {
        for (const jsx of ['react-jsx', 'react-jsxdev']) {
            run(process.argv[2] || 'tsc', ['--strict', ...resolution, '--target', 'ES2022',
                '--jsx', jsx, '--jsxImportSource', 'lume-ssr', 'page.tsx', 'subpaths.ts', 'direct.ts', 'options.ts', 'sequence.tsx', 'jsx-children.tsx', 'key-auto.tsx', 'native-boolean.tsx', 'a11y-attributes.tsx', 'cssom-style.tsx', 'generic-components.tsx', 'thenable-components.tsx', 'thenable-components-contract.tsx', 'readonly-data-array.tsx', 'readonly-children.tsx', 'readonly-negative.tsx', 'readonly-annotated.tsx', 'readonly-migration.ts', 'readonly-shape-unsafe.tsx', 'readonly-shape-controls.tsx', 'readonly-shape-conservative.tsx', 'readonly-shape-array-thenable.tsx']);
            run(process.execPath, ['page.js']);
            run(process.execPath, ['subpaths.js']);
            run(process.execPath, ['direct.js']);
            run(process.execPath, ['options.js']);
            run(process.execPath, ['sequence.js']);
            for (const node of [process.execPath, ...process.argv.slice(3)]) {
                run(node, ['jsx-children.js']);
                run(node, ['key-auto.js']);
                run(node, ['native-boolean.js']);
                run(node, ['a11y-attributes-check.mjs']);
                run(node, ['cssom-style-check.mjs']);
                run(node, ['generic-components.js']);
                run(node, ['thenable-components.js']);
                run(node, ['thenable-components-contract.js']);
                run(node, ['readonly-data-array.js']);
                run(node, ['readonly-children.js']);
                run(node, ['readonly-annotated.js']);
                run(node, ['readonly-shape-controls.js']);
            }
        }
        run(process.argv[2] || 'tsc', ['--strict', ...resolution, '--target', 'ES2022',
            '--declaration', '--emitDeclarationOnly', '--declarationDir', 'declarations', 'options.ts']);
        const declarations = readFileSync(join(cwd, 'declarations/options.d.ts'), 'utf8');
        assert.match(declarations, /report\(init: HtmlResponseOptions<PageProps>\): Response/);
        assert.match(declarations, /document\(options: DocumentOptions<SyncDocumentSlot>\): string/);
        assert.match(declarations, /from 'lume-ssr\/render'/);
        assert.doesNotMatch(declarations, /lume-ssr\/types|call-args|node_modules/);
        run(process.argv[2] || 'tsc', ['--strict', ...resolution, '--target', 'ES2022',
            '--jsx', 'react', '--jsxFactory', 'h', '--jsxFragmentFactory', 'Fragment', 'classic.tsx', 'sequence.tsx', 'jsx-children.tsx', 'native-boolean.tsx', 'a11y-attributes.tsx', 'cssom-style.tsx', 'generic-components.tsx', 'thenable-components.tsx', 'thenable-components-contract.tsx', 'readonly-data-array.tsx', 'readonly-children.tsx', 'readonly-negative.tsx', 'readonly-annotated.tsx', 'readonly-migration.ts', 'readonly-shape-unsafe.tsx', 'readonly-shape-controls.tsx', 'readonly-shape-conservative.tsx', 'readonly-shape-array-thenable.tsx']);
        run(process.execPath, ['classic.js']);
        run(process.execPath, ['sequence.js']);
        for (const node of [process.execPath, ...process.argv.slice(3)]) {
            run(node, ['jsx-children.js']);
            run(node, ['native-boolean.js']);
            run(node, ['a11y-attributes-check.mjs']);
            run(node, ['cssom-style-check.mjs']);
            run(node, ['generic-components.js']);
            run(node, ['thenable-components.js']);
            run(node, ['thenable-components-contract.js']);
            run(node, ['readonly-data-array.js']);
            run(node, ['readonly-children.js']);
            run(node, ['readonly-annotated.js']);
            run(node, ['readonly-shape-controls.js']);
        }
    }
    console.log(filename, 'passed packed resources, ESM and all six typed exports; production, development and classic TSX (NodeNext and Bundler)');
} finally {
    rmSync(cwd, { recursive: true, force: true });
}
