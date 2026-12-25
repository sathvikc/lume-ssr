import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { startServer } from './build/server.js';

const chrome = process.argv[2];
if (!chrome) throw Error('Pass an absolute Chrome executable path');
const { origin, close } = await startServer();
const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true, headless: true });
const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 800, height: 900 } });
await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
const payload = '"<img src=x onerror=alert(1)> &copy;';
const note = '\n</textarea><script>alert(1)</script> &copy;\nlast';
const normalized = entries => entries.map(([key, value]) => [key, value.replace(/\r\n?/g, '\n')]);
const rows = page => page.locator('dl').evaluate(node => {
    const children = [...node.children];
    return children.filter(child => child.tagName === 'DT').map(child => [child.textContent, child.nextElementSibling.textContent]);
});
const pair = (entries, name) => entries.filter(([key]) => key === name).map(([, value]) => value);
const expectFields = (entries, expected) => {
    assert.deepEqual(entries, expected);
    for (const name of ['disabled', 'unavailable', 'ignore']) assert.deepEqual(pair(entries, name), []);
};
const received = [];
const initialExpected = [
    ['name', 'Workshop'], ['delivery', 'pickup'], ['tag', 'manual'], ['tag', 'support'],
    ['topic', '&copy;'], ['topic', '<fast>'], ['locale', 'es'], ['notify', 'on'],
    ['note', '\nBring & review <notes>'], ['workshop', 'W-1'], ['reference', 'R-1'], ['source', 'workshop']
];
const editedExpected = [
    ['name', payload], ['delivery', 'remote'], ['tag', 'support'], ['tag', 'training'],
    ['topic', '&copy;'], ['topic', 'accessibility'], ['locale', 'en'],
    ['note', '<'], ['workshop', 'W-1'], ['reference', 'R-1'], ['intent', 'check'], ['source', 'workshop']
];
const hash = content => createHash('sha256').update(content).digest('hex');
async function parity(query, init) {
    const results = await Promise.all(['/buffered', '/streamed'].map(path => fetch(origin + path + query, init)));
    assert.equal(results[0].status, results[1].status);
    const [a,b] = await Promise.all(results.map(r => r.text()));
    assert.equal(a.replace('action="/buffered"', 'action="/streamed"'), b);
    assert.doesNotMatch(a, /<script\b|data-lume-boundary/);
    return { status: results[0].status, bytes: Buffer.byteLength(a), sha256: hash(a) };
}
async function submit(page, button, method, status) {
    const [response] = await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), button.click()]);
    assert(response);
    assert.equal(response.status(), status);
    const request = response.request();
    assert.equal(request.method(), method);
    assert.match(response.headers()['content-security-policy'], /script-src 'none'/);
    const wire = Array.from(method === 'GET' ? new URL(request.url()).searchParams : new URLSearchParams(request.postData()));
    return wire;
}
try {
    for (const mode of ['/buffered', '/streamed']) {
        const page = await context.newPage();
        const response = await page.goto(origin + mode);
        assert.equal(response.status(), 200);
        assert.equal(await page.locator('script').count(), 0);
        assert.equal(await page.locator('#note').inputValue(), initialExpected.find(([key]) => key === 'note')[1]);
        const entries = await page.locator('form').evaluate(form => Array.from(new FormData(form).entries()));
        expectFields(entries, initialExpected);
        const withSubmitter = await page.locator('form').evaluate(form => Array.from(new FormData(form, form.querySelector('[value=preview]')).entries()));
        expectFields(withSubmitter, [...initialExpected.slice(0,-1), ['intent', 'preview'], initialExpected.at(-1)]);
        const name = page.getByLabel('Name', { exact: true });
        await name.fill('');
        await page.getByRole('button', { name: 'Preview by GET' }).click();
        assert.equal(page.url(), origin + mode);
        assert.equal(await name.evaluate(control => control.validity.valueMissing), true);
        await name.fill('Workshop');
        await page.getByRole('button', { name: 'Not a submit button' }).click();
        assert.equal(page.url(), origin + mode);
        const get = await submit(page, page.getByRole('button', { name: 'Preview by GET' }), 'GET', 200);
        expectFields(normalized(get), [...initialExpected.slice(0,-1), ['intent', 'preview'], initialExpected.at(-1)]);
        assert.equal(pair(get,'note')[0], '\r\nBring & review <notes>');
        assert.deepEqual(await rows(page), normalized(get));
        await page.getByLabel('Name', { exact: true }).fill(payload);
        await page.getByRole('radio', { name: 'remote' }).check();
        await page.getByRole('checkbox', { name: 'manual' }).uncheck();
        await page.getByRole('checkbox', { name: 'training' }).check();
        await page.getByLabel('Topics (choose more than one)').selectOption(['&copy;', 'accessibility']);
        await page.getByLabel('Language', { exact: true }).selectOption('en');
        await page.getByRole('checkbox', { name: 'Notify me' }).uncheck();
        await page.getByLabel('Delivery note').fill('<');
        const bad = await submit(page, page.getByRole('button', { name: 'Check by POST' }), 'POST', 422);
        expectFields(bad, editedExpected);
        assert.deepEqual(await rows(page), editedExpected);
        assert.equal(await page.getByLabel('Name', { exact: true }).inputValue(), payload);
        assert.equal(await page.locator('#note').inputValue(), '<');
        assert.equal(await page.locator('#note').getAttribute('aria-invalid'), 'true');
        assert.equal(await page.locator('#note').getAttribute('aria-describedby'), 'note-error');
        assert.equal(await page.locator('#summary a').getAttribute('href'), '#note');
        assert.equal(await page.locator('img, script, [onerror]').count(), 0);
        const rerendered = await page.locator('form').evaluate(form => Array.from(new FormData(form).entries()));
        expectFields(rerendered, editedExpected.filter(([key]) => key !== 'intent'));
        await page.getByLabel('Delivery note').fill(note);
        const good = await submit(page, page.getByRole('button', { name: 'Check by POST' }), 'POST', 200);
        const wanted = editedExpected.map(([key, value]) => [key, key === 'note' ? note : value]);
        expectFields(normalized(good), wanted);
        assert.equal(pair(good,'note')[0], note.replace(/\n/g,'\r\n'));
        assert.deepEqual(await rows(page), wanted);
        assert.equal(await page.locator('#note').inputValue(), note);
        assert.equal(await page.locator('#note-error, img, script, [onerror]').count(), 0);
        received.push({ mode, formData: entries, get, validation: bad, correctedPost: good });
        await page.close();
    }
    assert.deepEqual(received[0].get, received[1].get);
    assert.deepEqual(received[0].validation, received[1].validation);
    assert.deepEqual(received[0].correctedPost, received[1].correctedPost);
    const invalid = new URLSearchParams(editedExpected);
    const duplicate = new URLSearchParams(invalid); duplicate.append('delivery','pickup');
    const unknown = new URLSearchParams(invalid); unknown.append('topic','retired');
    const get = '?' + new URLSearchParams(received[0].get);
    const checks = {
        initial: await parity(''),
        get: await parity(get),
        invalid: await parity('', { method: 'POST', body: invalid }),
        corrected: await parity('', { method: 'POST', body: new URLSearchParams(received[0].correctedPost) })
    };
    assert.equal(checks.invalid.status, 422);
    for (const path of ['/buffered', '/streamed']) {
        for (const bad of [duplicate, unknown]) assert.equal((await fetch(origin + path, { method: 'POST', body: bad })).status, 400);
        assert.equal((await fetch(origin + path, { method: 'POST', body: 'wrong type' })).status, 415);
        assert.equal((await fetch(origin + path, { method: 'POST', body: 'x'.repeat(5000) })).status, 413);
        assert.equal((await fetch(origin + path, { method: 'PUT' })).status, 405);
        const head = await fetch(origin + path, { method: 'HEAD' });
        assert.equal(head.status, 200); assert.equal(await head.text(), '');
    }
    assert.equal((await fetch(origin + '/missing')).status, 404);
    console.log(JSON.stringify({ node: process.version, browser: browser.version(), playwright: '1.64.1', javascriptEnabled: false,
        checks, received }, null, 2));
} finally {
    await browser.close();
    await close();
}
