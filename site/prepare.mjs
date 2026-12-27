// Keep the package's public guides as the single source of truth.
// Only these public files are copied into the static site's input.
import { copyFile, mkdir, lstat, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = dirname(fileURLToPath(import.meta.url));
const root = dirname(site);
const output = join(site, 'generated-content');
const shared = ['CHANGELOG.md', 'docs/api-reference.md', 'docs/api-elements.md', 'docs/api-rendering.md',
    'docs/api-streams.md', 'docs/api-utilities.md', 'docs/client-hydration.md',
    'docs/extending.md', 'docs/portability.md'];
const own = ['index.md', 'quickstart.md', 'rendering.md', 'safety.md', 'examples.md', 'faq.md'];
const screenshots = ['form-pending.png', 'form-complete.png', 'inventory-search.png', 'inventory-validation.png',
    'ordered-report-pending.png', 'ordered-report-complete.png', 'selective-cart.png', 'svg-mathml.png',
    'dialog-review-open.png', 'dialog-review-receipt.png', 'srcdoc-report.png'];
const expected = new Set([...shared, ...own, ...screenshots.map(file => 'screenshots/' + file)]);

async function directory(path) {
    await mkdir(path, { recursive: true });
    const info = await lstat(path);
    if (!info.isDirectory() || info.isSymbolicLink()) throw Error('Expected directory: ' + path);
}
await directory(output);
await directory(join(output, 'docs'));
await directory(join(output, 'screenshots'));

// Refuse stale/unexpected inputs instead of deleting anything.
for (const dir of ['', 'docs', 'screenshots']) {
    for (const entry of await readdir(join(output, dir), { withFileTypes: true })) {
        if (!dir && ['docs', 'screenshots'].includes(entry.name) && entry.isDirectory()) continue;
        const name = dir ? dir + '/' + entry.name : entry.name;
        if (!entry.isFile() || !expected.has(name)) throw Error('Unexpected generated input: ' + name);
    }
}
for (const [source, files] of [[root, shared], [join(site, 'content'), own]]) {
    for (const file of files) {
        const input = join(source, file);
        if (!(await lstat(input)).isFile()) throw Error('Expected ordinary source file: ' + input);
        await copyFile(input, join(output, file));
    }
}
for (const file of screenshots) {
    const input = join(root, 'examples', 'screenshots', 'images', file);
    if (!(await lstat(input)).isFile()) throw Error('Expected ordinary screenshot: ' + input);
    await copyFile(input, join(output, 'screenshots', file));
}
console.log('Prepared ' + (shared.length + own.length) + ' documentation pages and ' + screenshots.length + ' screenshots');
