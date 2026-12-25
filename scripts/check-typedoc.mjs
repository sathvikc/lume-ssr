// Compare the six declaration entries in two actual installed packs.
// Supply a separate tools project with TypeDoc, its Markdown plugin and TS.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [toolsPath, oldPack, newPack] = process.argv.slice(2);
assert(toolsPath && oldPack && newPack, 'Supply tools directory, old tarball and new tarball');
const tools = resolve(toolsPath);
const require = createRequire(join(tools, 'package.json'));
const ts = require('typescript');
for (const [name, version] of Object.entries({
    typedoc: '0.28.20', 'typedoc-plugin-markdown': '4.14.1', typescript: '5.9.3'
})) assert.equal(JSON.parse(readFileSync(join(tools, 'node_modules', name, 'package.json'))).version, version);
const root = mkdtempSync(join(tools, 'lume-ssr-types-'));
const entries = ['index', 'jsx-runtime', 'jsx-dev-runtime', 'jsx', 'render', 'utils'];
const options = ['DocumentOptions', 'DocumentSlot', 'HtmlResponseOptions', 'StreamOptions', 'SyncDocumentSlot'];
function snapshot(dir) {
    return Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter(entry => entry.isFile() && entry.name.endsWith('.md')).map(entry => {
            const file = join(entry.parentPath, entry.name);
            return [file.slice(dir.length + 1), createHash('sha256').update(readFileSync(file)).digest('hex')];
        }).sort(([a], [b]) => a.localeCompare(b)));
}

function generate(pack, version) {
    const cwd = join(root, version);
    mkdirSync(cwd);
    writeFileSync(join(cwd, 'package.json'), '{"private":true,"type":"module"}');
    execFileSync('npm', ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', resolve(pack)],
        { cwd, stdio: 'ignore' });
    const installed = join(cwd, 'node_modules/lume-ssr');
    assert.equal(JSON.parse(readFileSync(join(installed, 'package.json'))).version, version);
    mkdirSync(join(cwd, 'input'));
    cpSync(installed, join(cwd, 'input/ssr'), { recursive: true });
    const inputs = entries.map(name => join(cwd, 'input/ssr/types', name + '.d.ts'));
    writeFileSync(join(cwd, 'tsconfig.json'), JSON.stringify({ compilerOptions: {
        target: 'ES2022', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true, types: []
    }, files: inputs }));
    const out = join(cwd, 'md');
    writeFileSync(join(cwd, 'typedoc.json'), JSON.stringify({
        name: 'Lume SSR API', entryPoints: entries.map(name => 'input/ssr/types/' + name + '.d.ts'), tsconfig: 'tsconfig.json',
        plugin: ['typedoc-plugin-markdown'], out, json: 'reflections.json', readme: 'none',
        entryFileName: 'index', hidePageHeader: true, hideBreadcrumbs: true,
        disableSources: true, cleanOutputDir: true
    }));
    function run() {
        const result = spawnSync(process.execPath, [join(tools, 'node_modules/typedoc/bin/typedoc'), '--options', 'typedoc.json'],
            { cwd, encoding: 'utf8', timeout: 60000 });
        assert.ifError(result.error);
        assert.equal(result.status, 0, result.stdout + result.stderr);
        const warnings = (result.stdout + result.stderr).split('\n').filter(line => line.includes('[warning]') &&
            !line.includes('Found '));
        assert(warnings.every(line => line.includes('not included in the documentation')));
        return warnings.map(line => /\[warning\] (\w+),/.exec(line)?.[1]).sort();
    }
    const warnings = run(), files = snapshot(out);
    assert.deepEqual(run(), warnings);
    assert.deepEqual(snapshot(out), files, 'repeat Markdown generation changed');

    const project = JSON.parse(readFileSync(join(cwd, 'reflections.json')));
    const program = ts.createProgram(inputs, { target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, strict: true, types: [] });
    assert.deepEqual(ts.getPreEmitDiagnostics(program), []);
    const checker = program.getTypeChecker(), exportNames = {}, signatures = {};
    const reflections = new Map();
    function collect(node) {
        if (typeof node.id === 'number') reflections.set(node.id, node);
        for (const child of node.children ?? []) collect(child);
    }
    collect(project);
    let reexports = 0;
    for (const [i, input] of inputs.entries()) {
        const file = program.getSourceFile(input);
        const symbols = checker.getExportsOfModule(checker.getSymbolAtLocation(file));
        const module = project.children.find(child => child.name === entries[i]);
        exportNames[entries[i]] = symbols.map(symbol => symbol.getName()).sort();
        assert.deepEqual([...new Set((module.children ?? []).map(child => child.name))].sort(), exportNames[entries[i]]);
        reexports += module.children.filter(child => child.kind === 4194304).length;
        for (const symbol of symbols) {
            const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
            if (!(target.flags & ts.SymbolFlags.Function) && symbol.getName() !== 'jsxs') continue;
            const type = checker.getTypeOfSymbolAtLocation(target, target.valueDeclaration ?? target.declarations[0]);
            const count = checker.getSignaturesOfType(type, ts.SignatureKind.Call).length;
            const refs = module.children.filter(child => child.name === symbol.getName());
            const alias = refs.find(child => child.kind === 4194304);
            let fn = refs.find(child => child.kind === 64) ?? (alias && reflections.get(alias.target));
            if (symbol.getName() === 'jsxs') {
                const variable = refs.find(child => child.kind === 32);
                assert.equal(variable?.type?.type, 'query');
                fn = reflections.get(variable.type.queryType.target);
                assert.equal(fn?.name, 'jsx');
            }
            assert.equal(fn?.signatures?.length, count, entries[i] + '/' + symbol.getName());
            signatures[entries[i] + '/' + symbol.getName()] = count;
        }
    }
    const page = (name, kind = 'type-aliases') => readFileSync(join(out, 'index', kind, name + '.md'), 'utf8');
    if (version === '0.4.0') {
        for (const name of options) assert(page(name, name === 'DocumentOptions' ? 'interfaces' : 'type-aliases').length);
        assert.match(page('renderDocument', 'functions'), /\[\x60DocumentOptions\x60\].*DocumentOptions\.md/);
        assert.match(page('renderToStream', 'functions'), /\[\x60StreamOptions\x60\].*StreamOptions\.md/);
        assert.match(page('htmlResponse', 'functions'), /\[HtmlResponseOptions\].*HtmlResponseOptions\.md/);
        assert.match(page('HtmlResponseOptions'), /props: \{ title: 'Stock' \}/);
        assert.match(page('StreamOptions'), /nonce\?/);
        assert.match(page('DocumentOptions', 'interfaces'), /htmlAttrs\?/);
    } else assert.doesNotMatch(page('renderDocument', 'functions'), /DocumentOptions\.md/);

    // Test importability (not merely extraction of the last overload's type).
    writeFileSync(join(cwd, 'imports.ts'),
        "import type { " + options.join(', ') + " } from 'lume-ssr';\n");
    const imported = ts.createProgram([join(cwd, 'imports.ts')], { noEmit: true,
        module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, strict: true, types: [] });
    const importErrors = ts.getPreEmitDiagnostics(imported);
    if (version === '0.4.0') assert.deepEqual(importErrors, []);
    else assert.equal(importErrors.length, options.length);
    return { warnings, exportNames, signatures, pages: Object.keys(files).length, reexports };
}
try {
    const old = generate(oldPack, '0.3.8'), next = generate(newPack, '0.4.0');
    assert.deepEqual(next.signatures, old.signatures);
    for (const name of entries) {
        const added = name === 'index' ? options : name === 'render'
            ? ['DocumentOptions', 'DocumentSlot', 'SyncDocumentSlot'] : [];
        assert.deepEqual(next.exportNames[name], [...old.exportNames[name], ...added].sort());
    }
    assert.equal(old.warnings.length, 17);
    assert.equal(next.warnings.length, 14);
    assert.deepEqual(next.warnings, old.warnings.filter(name => !options.includes(name)).concat('OptionalProps').sort());
    const summary = ({ warnings, exportNames, signatures, pages, reexports }) => ({
        warnings, pages, reexports, exports: Object.values(exportNames).flat().length,
        functionsAndJsxs: Object.keys(signatures).length, callSignatures: Object.values(signatures).reduce((a, b) => a + b, 0)
    });
    console.log(JSON.stringify({ baseline: summary(old), candidate: summary(next) }, null, 2));
} finally {
    rmSync(root, { recursive: true, force: true });
}
