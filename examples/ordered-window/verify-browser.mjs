import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from './server.mjs';

const server = await startServer();
const browser = await chromium.launch({ executablePath: process.argv[2], args: ['--no-sandbox'] });
try {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    const evidence = [];
    for (const mode of ['sequential', 'bounded', 'eager']) {
        const response = await page.goto(server.origin + '/?mode=' + mode);
        assert.equal(response.status(), 202);
        assert.match(response.headers()['content-security-policy'], /script-src 'none'/);
        const rows = await page.locator('ol > li').allTextContents();
        assert.deepEqual(rows, ['Tea & coffee: 20', '<Seasonal>: 21', 'Rice: 22', 'Café: 23',
            'Mango 🥭: 24', 'Oats: 25', 'A "quote": 26', 'Bread: 27', 'Apples: 28',
            'Pears: 29', 'Beans: 30', 'Lentils: 31']);
        assert.equal(await page.locator('script,[data-lume-boundary],seasonal').count(), 0);
        assert.equal(await page.locator('body > p').textContent(), 'Report complete.');
        evidence.push({ mode, rows, scripts: 0, footer: true });
    }
    await context.close();
    console.log(JSON.stringify({ browser: browser.version(), javaScriptEnabled: false, evidence }, null, 2));
} finally {
    await browser.close();
    await server.close();
}
