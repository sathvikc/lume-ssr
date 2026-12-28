// Fail closed if a new source file goes missing from the coverage report.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

async function list(dir) {
    const files = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const name = join(dir, entry.name);
        if (entry.isDirectory()) files.push(...await list(name));
        else if (/\.[cm]?js$/.test(name)) files.push(name);
    }
    return files;
}
const sources = (await list('src')).sort();
const { total, ...report } = JSON.parse(await readFile('coverage/coverage-summary.json', 'utf8'));
assert.ok(sources.length, 'No runtime source files found');
const covered = Object.keys(report).map(path => relative(process.cwd(), path)).sort();
assert.deepEqual(covered, sources, 'Every shipped runtime JS module must appear in coverage');
for (const [name, row] of Object.entries({ total, ...report })) {
    for (const metric of ['statements', 'branches', 'functions', 'lines']) {
        const { covered, total, skipped } = row[metric];
        assert.equal(skipped, 0, name + ': skipped ' + metric);
        assert.equal(covered, total, name + ': uncovered ' + metric);
    }
}
for (const file of sources) {
    const text = await readFile(file, 'utf8');
    assert.doesNotMatch(text, /(?:\/\/|\/\*)\s*(?:c8|v8|istanbul|node:coverage)\s+(?:ignore|disable)/i,
        'Do not hide runtime code from coverage: ' + file.split(sep).join('/'));
}
console.log(sources.length + ' shipped JS modules covered; no ignored or missing modules.');
