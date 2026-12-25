import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const expressDir = join(root, 'examples/express-http');
const installed = join(expressDir, 'node_modules/lume-ssr');
const [playwrightPath, chromiumPath, outputPath] = process.argv.slice(2);
assert(playwrightPath && chromiumPath, 'Supply installed Playwright ESM entry and compatible Chromium executable');
const output = resolve(outputPath ?? join(root, 'examples/screenshots'));
const images = join(output, 'images');
await mkdir(images, { recursive: true });
const packageVersion = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8')).version;
const { chromium } = await import(pathToFileURL(resolve(playwrightPath)));
const browser = await chromium.launch({ executablePath: resolve(chromiumPath), headless: true, chromiumSandbox: true });
const work = await mkdtemp(join(expressDir, 'build/capture-'));
const manifest = { renderer: packageVersion, browser: browser.version(), deviceScaleFactor: 1, screenshots: [], checks: {} };
const load = path => import(pathToFileURL(path));

function gate() {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}
async function closeServer(server) {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
}
async function localPage(origin, viewport, javaScriptEnabled, run) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, javaScriptEnabled });
    const blocked = [], errors = [];
    await context.route('**/*', route => {
        const url = route.request().url();
        if (new URL(url).origin === origin) return route.continue();
        blocked.push(url);
        return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
        if (message.type() === 'error' && /Content Security Policy|Refused to/i.test(message.text())) {
            errors.push(message.text());
        }
    });
    try {
        await run(page);
        assert.deepEqual(blocked, [], 'unexpected non-loopback request');
        assert.deepEqual(errors, [], 'browser or CSP errors');
    } finally {
        await context.close();
    }
}
async function capture(page, name, state, javaScriptEnabled) {
    const path = join(images, name + '.png');
    await page.screenshot({ path, animations: 'disabled', caret: 'hide' });
    const bytes = await readFile(path);
    const viewport = page.viewportSize();
    assert.equal(bytes.readUInt32BE(16), viewport.width);
    assert.equal(bytes.readUInt32BE(20), viewport.height);
    const entry = { file: 'images/' + name + '.png', viewport, javaScriptEnabled, state,
        bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
    manifest.screenshots.push(entry);
    console.log(JSON.stringify(entry));
}
async function noOverflow(page) {
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'horizontal document overflow');
}
async function compile(source, target) {
    await cp(source, target, { recursive: true });
    execFileSync(process.execPath, [join(expressDir, 'node_modules/typescript/bin/tsc'), '-p', join(target, 'tsconfig.json')], { stdio: 'inherit' });
}

try {
    const { createApp } = await load(join(expressDir, 'build/app.js'));
    let active;
    const nextForm = () => (active = { data: gate(), started: gate() });
    const app = createApp({
        formStatus(signal) {
            const item = active;
            assert(item, 'unexpected form request');
            const abort = () => item.data.reject(signal.reason);
            signal.addEventListener('abort', abort, { once: true });
            item.started.resolve();
            return item.data.promise.finally(() => signal.removeEventListener('abort', abort));
        }
    });
    const formServer = app.listen(0, '127.0.0.1');
    await once(formServer, 'listening');
    const formOrigin = 'http://127.0.0.1:' + formServer.address().port;
    try {
        async function layout(page) {
            await page.waitForFunction(() => getComputedStyle(document.querySelector('#request')).display === 'grid');
            await noOverflow(page);
            const values = await page.evaluate(() => {
                const box = selector => {
                    const rect = document.querySelector(selector).getBoundingClientRect();
                    return { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), bottom: Math.round(rect.bottom) };
                };
                return { width: innerWidth, documentWidth: document.documentElement.scrollWidth,
                    noteLabel: box('label[for=note]'), note: box('#note'),
                    topicsLabel: box('label[for=topics]'), topics: box('#topics') };
            });
            assert(values.noteLabel.bottom <= values.note.y);
            assert(values.topicsLabel.bottom <= values.topics.y);
            assert.equal(values.noteLabel.x, values.note.x);
            assert.equal(values.topicsLabel.x, values.topics.x);
            return values;
        }
        const layouts = [];
        for (const width of [320, 800]) {
            await localPage(formOrigin, { width, height: 720 }, true, async page => {
                const item = nextForm();
                await page.goto(formOrigin + '/form', { waitUntil: 'commit' });
                await page.getByText('Checking availability…', { exact: true }).waitFor();
                layouts.push(await layout(page));
                item.data.resolve('Available for preview');
                await page.getByText('Available for preview', { exact: true }).waitFor();
            });
        }
        await localPage(formOrigin, { width: 390, height: 844 }, true, async page => {
            const item = nextForm();
            const response = await page.goto(formOrigin + '/form', { waitUntil: 'commit' });
            assert.equal(response.status(), 200);
            await page.getByText('Checking availability…', { exact: true }).waitFor();
            layouts.push(await layout(page));
            const note = page.locator('#note'), topics = page.locator('#topics'), notify = page.locator('[name=notify]');
            const text = 'Please review <stock> & billing.';
            await note.fill(text);
            await topics.selectOption(['billing', 'other']);
            await notify.uncheck();
            await note.focus();
            const handles = await Promise.all([note.elementHandle(), topics.elementHandle(), notify.elementHandle()]);
            const values = async () => {
                assert.equal(await note.inputValue(), text);
                assert.deepEqual(await topics.evaluate(el => [...el.selectedOptions].map(option => option.value)), ['billing', 'other']);
                assert.equal(await notify.isChecked(), false);
            };
            await values();
            assert(await note.evaluate(el => document.activeElement === el));
            await capture(page, 'form-pending', 'Native inputs edited while the independent availability promise remains unresolved.', true);
            item.data.resolve('Available for preview');
            await page.getByText('Available for preview', { exact: true }).waitFor();
            await values();
            for (const handle of handles) assert(await handle.evaluate(el => el.isConnected && el.closest('form')?.id === 'request'));
            assert(await note.evaluate(el => document.activeElement === el));
            assert.equal(await page.locator('form [data-lume-boundary]').count(), 0);
            assert.equal(await page.locator('section[aria-label=Availability] [data-lume-boundary]').count(), 0);
            await capture(page, 'form-complete', 'Same edited inputs, same nodes and focus after the nonce-authorized availability swap.', true);
            const [posted] = await Promise.all([
                page.waitForResponse(res => res.request().method() === 'POST' && res.url().endsWith('/form/preview')),
                page.getByRole('button', { name: 'Preview' }).click()
            ]);
            assert.equal(posted.status(), 200);
            await page.getByText('Preview only; not saved.', { exact: true }).waitFor();
            await values();
            assert.equal(await page.locator('script').count(), 0);
        });
        await localPage(formOrigin, { width: 390, height: 844 }, false, async page => {
            const item = nextForm();
            const navigation = page.goto(formOrigin + '/form?buffered=1');
            await item.started.promise;
            item.data.resolve('Available for preview');
            await navigation;
            await page.getByText('Available for preview', { exact: true }).waitFor();
            assert.equal(await page.locator('script').count(), 0);
            await layout(page);
        });
        manifest.checks.form = { layouts, editsAndFocusPreserved: true, nativePostStatus: 200, scriptFreeBuffered: true };
    } finally {
        active?.data.resolve('Available for preview');
        await closeServer(formServer);
    }

    const { startInventoryServer } = await load(join(installed, 'examples/inventory/server.mjs'));
    const inventory = await startInventoryServer();
    try {
        await localPage(inventory.origin, { width: 800, height: 680 }, false, async page => {
            const response = await page.goto(inventory.origin + '/?q=coffee');
            assert.equal(response.status(), 200);
            await page.getByText('1 supply found for “coffee”', { exact: true }).waitFor();
            assert.equal(await page.locator('script').count(), 0);
            await noOverflow(page);
            await capture(page, 'inventory-search', 'Native GET search for coffee, JavaScript disabled.', false);
            await page.getByRole('link', { name: 'Request Tea & coffee' }).click();
            await page.locator('#quantity').fill('13');
            await page.locator('#note').fill('Workshop pantry');
            const [invalid] = await Promise.all([
                page.waitForResponse(res => res.request().method() === 'POST' && res.url().endsWith('/request')),
                page.getByRole('button', { name: 'Submit request' }).click()
            ]);
            assert.equal(invalid.status(), 422);
            await page.getByText('Only 12 are available.', { exact: true }).waitFor();
            assert.equal(await page.locator('#quantity').inputValue(), '13');
            assert.equal(await page.locator('#quantity').getAttribute('aria-invalid'), 'true');
            await page.setViewportSize({ width: 390, height: 844 });
            await noOverflow(page);
            await capture(page, 'inventory-validation', 'Native POST returns 422, preserving the submitted value and showing a field error.', false);
            await page.locator('#quantity').fill('2');
            const [redirect] = await Promise.all([
                page.waitForResponse(res => res.request().method() === 'POST' && res.status() === 303),
                page.getByRole('button', { name: 'Submit request' }).click()
            ]);
            assert.equal(redirect.status(), 303);
            await page.getByRole('heading', { name: 'Request recorded' }).waitFor();
            assert.match(page.url(), /\/receipt\/1$/);
            await page.reload();
            await page.getByRole('heading', { name: 'Request recorded' }).waitFor();
        });
        manifest.checks.inventory = { javascriptDisabled: true, searchStatus: 200, invalidStatus: 422, submittedRedirect: 303, receiptReload: true };
    } finally { await closeServer(inventory.server); }

    const reportRoot = join(installed, 'examples/ordered-report');
    const { startReportServer } = await load(join(reportRoot, 'server.mjs'));
    const { orderedReport } = await load(join(reportRoot, 'report.mjs'));
    const rowGate = gate();
    const report = await startReportServer({ extra: {
        // Use the actual orderedReport and real fixture cursor. Hold the
        // third row for a deterministic, observable partial DOM.
        capture(openRows, signal) {
            return orderedReport(async function* (workSignal) {
                let index = 0;
                for await (const row of openRows(workSignal)) {
                    if (index++ === 2) await rowGate.promise;
                    workSignal.throwIfAborted();
                    yield row;
                }
            }, { signal });
        }
    } });
    try {
        await localPage(report.origin, { width: 800, height: 440 }, false, async page => {
            const response = await page.goto(report.origin + '/?mode=capture&count=4&delay=0', { waitUntil: 'commit' });
            assert.equal(response.status(), 200);
            await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 2);
            assert.equal(await page.locator('#report-complete').count(), 0);
            assert.equal(await page.locator('script').count(), 0);
            await noOverflow(page);
            await capture(page, 'ordered-report-pending', 'First two real ordered rows parsed; third row held and completion note absent.', false);
            rowGate.resolve();
            await page.locator('#report-complete').waitFor();
            assert.deepEqual(await page.locator('tbody tr').evaluateAll(rows => rows.map(row => row.getAttribute('data-row'))), ['1', '2', '3', '4']);
            assert.equal(report.runs.at(-1).complete, true);
            await capture(page, 'ordered-report-complete', 'All four real rows and the completion note, without browser JavaScript.', false);
        });
        manifest.checks.orderedReport = { beforeRows: 2, afterRows: 4, completion: true, javascriptDisabled: true };
    } finally { rowGate.resolve(); await report.close(); }

    const cartDir = join(work, 'cart');
    await compile(join(installed, 'examples/selective-enhancement'), cartDir);
    const { startDemo } = await load(join(cartDir, 'server.mjs'));
    const cart = await startDemo();
    try {
        await localPage(cart.origin, { width: 760, height: 540 }, true, async page => {
            await page.goto(cart.origin + '/choose/a');
            assert.equal(await page.locator('#cart').getAttribute('open'), null);
            assert.equal(cart.events.filter(event => event.kind === 'request').length, 0);
            await page.locator('#cart-trigger').click();
            await page.waitForFunction(() => document.querySelectorAll('#cart-results li').length === 3);
            assert.equal(await page.locator('#cart-results img').count(), 0);
            assert(cart.events.some(event => event.path === '/api/cart' && event.kind === 'request'));
            const url = page.url();
            await page.locator('#q').fill('gloves');
            await page.getByRole('button', { name: 'Filter' }).click();
            await page.getByText('1 item for “gloves”', { exact: true }).waitFor();
            await page.getByText('Protective gloves × 1', { exact: true }).waitFor();
            assert.equal(page.url(), url);
            assert(cart.events.some(event => event.query === 'gloves' && event.kind === 'request'));
            await noOverflow(page);
            await capture(page, 'selective-cart', 'Opened lazy cart; shared JSX after JSON filters to gloves without navigation.', true);
        });
        await localPage(cart.origin, { width: 760, height: 540 }, false, async page => {
            await page.goto(cart.origin + '/choose/a');
            await page.goto(cart.origin + '/static');
            await page.locator('#q').fill('gloves');
            await page.getByRole('button', { name: 'Filter' }).click();
            await page.getByText('Protective gloves × 1', { exact: true }).waitFor();
            assert.match(page.url(), /\/cart\?/);
            assert.equal(await page.locator('script').count(), 0);
        });
        manifest.checks.selectiveCart = { unopenedRequests: 0, lazyOpen: true, filteredWithoutNavigation: true, noScriptNativeNavigation: true };
    } finally { await cart.close(); }

    const foreignDir = join(work, 'foreign');
    await compile(join(root, 'examples/foreign-content'), foreignDir);
    const { response: foreignResponse } = await load(join(foreignDir, 'build/view.js'));
    const foreignServer = createServer(async (req, res) => {
        if (req.url !== '/') { res.writeHead(204).end(); return; }
        const response = foreignResponse();
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(Buffer.from(await response.arrayBuffer()));
    }).listen(0, '127.0.0.1');
    await once(foreignServer, 'listening');
    const foreignOrigin = 'http://127.0.0.1:' + foreignServer.address().port;
    try {
        await localPage(foreignOrigin, { width: 680, height: 580 }, false, async page => {
            const response = await page.goto(foreignOrigin + '/');
            assert.equal(response.status(), 200);
            assert.equal(await page.locator('svg[role=img]').evaluate(el => el.namespaceURI), 'http://www.w3.org/2000/svg');
            assert.equal(await page.locator('math').evaluate(el => el.namespaceURI), 'http://www.w3.org/1998/Math/MathML');
            assert.deepEqual(await page.locator('svg[role=img] rect').evaluateAll(rects => rects.map(rect => Number(rect.getAttribute('width')))), [144, 90]);
            assert.deepEqual(await page.locator('tbody td').allTextContents(), ['8', '5']);
            const dimensions = await page.locator('math').evaluate(el => ({ width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height }));
            assert(dimensions.width > 0 && dimensions.height > 0);
            assert.equal(await page.locator('script').count(), 0);
            await noOverflow(page);
            await capture(page, 'svg-mathml', 'Actual native SVG chart, HTML table and rendered MathML fraction without scripts.', false);
            manifest.checks.foreign = { svgBars: [144, 90], counts: [8, 5], math: dimensions, javascriptDisabled: true };
        });
    } finally { await closeServer(foreignServer); }
    await writeFile(join(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    console.log('Captured', manifest.screenshots.length, 'actual browser screenshots.');
} finally {
    await browser.close();
    await rm(work, { recursive: true, force: true });
}
