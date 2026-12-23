import assert from 'node:assert/strict';
import { once } from 'node:events';
import { startInventoryServer } from './server.mjs';

const { chromium, firefox } = await import(process.argv[2] || 'playwright-core');
const browser = process.argv[3] === 'firefox' ? await firefox.launch() :
    await chromium.launch({ executablePath: process.argv[3], chromiumSandbox: true });
const { server, origin } = await startInventoryServer();
const probe = '"><span data-inert-probe>Note</span>&';

try {
    for (const javaScriptEnabled of [false, true]) {
        const page = await browser.newPage({ javaScriptEnabled, viewport: { width: 320, height: 800 } });
        page.setDefaultTimeout(8000);
        const errors = [];
        const offOrigin = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('request', request => {
            if (!request.url().startsWith(origin + '/')) offOrigin.push(request.url());
        });
        try {
            const initial = await page.goto(origin);
            assert.equal(initial.status(), 200);
            assert.match(initial.headers()['content-security-policy'], /script-src 'none'/);
            assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'Workshop inventory');
            await page.keyboard.press('Tab');
            assert.equal(await page.locator(':focus').textContent(), 'Skip to content');
            await page.keyboard.press('Enter');
            assert.equal(await page.locator(':focus').getAttribute('id'), 'content');
            // The real DOM should fit a 320px screen, even after dynamic form errors.
            const fits = async () => assert.ok(await page.evaluate(() =>
                document.documentElement.scrollWidth <= window.innerWidth));
            await fits();
            assert.equal(await page.locator('script').count(), 0);

            const search = page.getByRole('searchbox', { name: 'Search supplies' });
            await search.fill(probe);
            await page.getByRole('button', { name: 'Search' }).click();
            assert.equal(await search.inputValue(), probe);
            assert.equal(await page.locator('[data-inert-probe]').count(), 0);
            assert.ok((await page.getByRole('main').textContent()).includes(probe));
            await page.getByRole('link', { name: 'Clear search' }).click();
            await search.fill('coffee');
            await search.press('Enter');
            assert.match(await page.getByRole('main').textContent(), /1 supply found/);
            assert.equal(await page.getByRole('link', { name: 'Request Tea & coffee' }).count(), 1);
            await page.getByRole('link', { name: 'Request Tea & coffee' }).click();
            assert.equal(await page.getByLabel('Supply').inputValue(), 'tea');
            await page.goBack();
            assert.equal(await search.inputValue(), 'coffee');
            await page.getByRole('link', { name: 'Request Tea & coffee' }).click();

            const quantity = page.getByRole('spinbutton', { name: 'Quantity' });
            const note = page.getByRole('textbox', { name: 'Request note (optional)' });
            await quantity.fill('13');
            await note.fill(probe);
            const invalid = page.waitForResponse(response =>
                response.request().method() === 'POST' && response.url() === origin + '/request');
            await page.getByRole('button', { name: 'Submit request' }).click();
            assert.equal((await invalid).status(), 422);
            assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'Check your request');
            assert.equal(await page.title(), 'Check your request | Workshop supplies');
            assert.equal(await quantity.inputValue(), '13');
            assert.equal(await note.inputValue(), probe);
            assert.equal(await quantity.getAttribute('aria-invalid'), 'true');
            assert.equal(await quantity.getAttribute('aria-describedby'), 'quantity-error');
            assert.equal(await page.locator('#quantity-error').textContent(), 'Only 12 are available.');
            assert.equal(await page.locator('[data-inert-probe]').count(), 0);
            await page.getByRole('link', { name: 'Quantity: Only 12 are available.' }).click();
            assert.equal(await page.locator(':focus').getAttribute('id'), 'quantity');
            await fits();

            await quantity.fill('2');
            const posted = page.waitForResponse(response =>
                response.request().method() === 'POST' && response.url() === origin + '/request');
            await page.getByRole('button', { name: 'Submit request' }).click();
            assert.equal((await posted).status(), 303);
            assert.match(page.url(), /\/receipt\/[1-9][0-9]*$/);
            const receipt = page.url();
            const details = await page.getByRole('main').textContent();
            assert.ok(details.includes(probe));
            assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'Request recorded');
            assert.equal(await page.locator('[data-inert-probe]').count(), 0);
            assert.equal(await page.locator('script').count(), 0);
            await page.reload();
            assert.equal(page.url(), receipt);
            assert.equal(await page.getByRole('main').textContent(), details);
            await page.getByRole('link', { name: 'Return to inventory' }).click();
            await page.goBack();
            assert.equal(page.url(), receipt);
            assert.equal(await page.getByRole('main').textContent(), details);
            await fits();
            await page.setViewportSize({ width: 1024, height: 768 });
            await fits();
            assert.deepEqual(errors, []);
            assert.deepEqual(offOrigin, []);
            console.log(`${browser.browserType().name()} ${browser.version()}: native inventory navigation/form passed (JavaScript ${javaScriptEnabled ? 'enabled' : 'disabled'}).`);
        } finally {
            await page.close();
        }
    }
} finally {
    await browser.close();
    server.close();
    await once(server, 'close');
}
