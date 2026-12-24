// Copy into an installed consumer and pass a Playwright module and Chromium path.
import assert from 'node:assert/strict';
import { startSqliteList } from './node_modules/lume-ssr/examples/sqlite-list/server.mjs';
const playwright = await import(process.argv[2] || 'playwright-core');
const chromium = playwright.chromium ?? playwright.default.chromium;
const app = await startSqliteList();
let browser;
try {
    browser = await chromium.launch({ executablePath: process.argv[3] });
    const page = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 320, height: 800 } });
    let outside = 0;
    await page.route('**/*', route => {
        if (new URL(route.request().url()).origin === app.origin) return route.continue();
        outside++;
        return route.abort();
    });
    const response = await page.goto(app.origin);
    assert.equal(response.status(), 200);
    assert.match(response.headers()['content-security-policy'], /script-src 'none'/);
    assert.deepEqual(await page.getByRole('rowheader').allTextContents(),
        ['Tea & coffee', 'Filter <fine>', 'Gloves', '<script>not code</script>']);
    assert.equal(await page.getByRole('cell', { name: 'Stock unavailable' }).count(), 1);
    assert.equal(await page.locator('script').count(), 0);
    assert.equal(await page.locator('table caption').textContent(), 'Workshop stock');
    await page.getByLabel('Search supplies').fill('filter');
    await page.getByRole('button', { name: 'Search' }).click();
    await page.waitForURL('**/?q=filter');
    assert.deepEqual(await page.getByRole('rowheader').allTextContents(), ['Filter <fine>']);
    assert.equal(await page.getByRole('cell', { name: 'Stock unavailable' }).count(), 1);
    assert.equal(outside, 0);
    console.log('SQLite browser: native form, table headers, row fallback, escaped literal, JavaScript disabled');
} finally {
    try { await browser?.close(); } finally { await app.close(); }
}
