import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { buildSite } from './build-site.mjs';

const dir = await mkdtemp(join(tmpdir(), 'static-docs-'));
const mounts = ['', '/project/docs'];
const files = new Map();
for (const [i, mount] of mounts.entries()) {
    const output = join(dir, String(i));
    await buildSite(output, mount);
    for (const route of ['/', '/guide/setup/', '/reference/']) {
        files.set(mount + route, [join(output, route, 'index.html'), 'text/html; charset=utf-8']);
    }
    for (const name of ['site.css', 'pages.svg']) {
        files.set(mount + '/assets/' + name, [join(output, 'assets', name), name.endsWith('.css') ? 'text/css' : 'image/svg+xml']);
    }
}
const server = createServer(async (req, res) => {
    const file = files.get(req.url);
    if (!file) { res.writeHead(404).end(); return; }
    res.writeHead(200, {
        'content-type': file[1],
        'content-security-policy': "default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'"
    }).end(await readFile(file[0]));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
    browser = await chromium.launch({ executablePath: process.argv[2], args: ['--no-sandbox'] });
    for (const mount of mounts) {
        const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 360, height: 780 } });
        const page = await context.newPage();
        const failed = [];
        page.on('response', res => { if (res.status() >= 400) failed.push(res.url()); });
        const origin = 'http://127.0.0.1:' + server.address().port;
        await page.goto(origin + mount + '/');
        assert.equal(await page.title(), 'Overview & goals | Field notes');
        assert.equal(await page.locator('html').getAttribute('dir'), 'ltr');
        assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
        assert.equal(await page.locator('body').getAttribute('class'), 'docs');
        assert.equal(await page.locator('h1').textContent(), 'Overview & goals');
        assert.equal(await page.locator('script').count(), 0);
        assert.ok(await page.locator('img').evaluate(img => img.naturalWidth > 0));
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.getByRole('link', { name: 'setup guide' }).click();
        assert.equal(page.url(), origin + mount + '/guide/setup/#user-content-install');
        assert.equal(await page.locator('a[aria-current=page]').textContent(), 'Setup');
        await page.getByRole('link', { name: 'the reference' }).click();
        await page.getByRole('link', { name: 'the setup section' }).click();
        assert.equal(page.url(), origin + mount + '/guide/setup/#user-content-install-1');
        assert.equal(await page.locator(':target').textContent(), 'Install');
        assert.ok(await page.locator('img').evaluate(img => img.naturalWidth > 0));
        assert.deepEqual(failed, []);
        await context.close();
    }
    console.log('Chromium ' + browser.version() + ': root and subpath navigation, anchors, images, mobile width, JavaScript disabled.');
} finally {
    await browser?.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
}
