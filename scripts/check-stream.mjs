// Optional browser check. Pass a Playwright Core ESM entry and Chromium path.
import assert from 'node:assert/strict';
import { h, renderToStream, Suspense } from 'lume-ssr';

const { chromium } = await import(process.argv[2] || 'playwright-core');
const browser = await chromium.launch({
    executablePath: process.argv[3], headless: true, chromiumSandbox: true
});
try {
    for (const first of ['child', 'parent']) {
        let finish;
        const pending = new Promise(resolve => { finish = resolve; });
        const child = first === 'child' ? Promise.resolve('done') : pending;
        const parent = first === 'parent' ? Promise.resolve('done') : pending;
        const stream = renderToStream(() => h('main', null,
            h(Suspense, { fallback: 'parent' },
                h('section', null, h(Suspense, { fallback: 'child' }, child), '/', parent))
        ));

        const chunks = [];
        for await (const chunk of stream) {
            chunks.push(new TextDecoder().decode(chunk));
            if (chunks.length === 2) finish('done');
        }
        assert.equal(chunks.length, 3);
        assert.ok(chunks[1].includes(`data-lume-chunk="${first === 'child' ? 0 : 1}"`));

        // Parse scripts and templates in wire order in a fresh document.
        const page = await browser.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.setContent(chunks.join(''));
        assert.deepEqual(errors, []);
        assert.equal(await page.locator('main').innerHTML(), '<section>done/done</section>');
        assert.equal(await page.locator('template[data-lume-chunk]').count(), 0);
        await page.close();
        console.log(browser.version(), first + ' first passed');
    }
} finally {
    await browser.close();
}
