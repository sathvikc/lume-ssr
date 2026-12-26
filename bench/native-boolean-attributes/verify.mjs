import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { parse } from 'parse5';
import { chromium } from 'playwright';
import { literal, booleans } from './native-boolean.js';

const chrome = process.argv[2];
assert.ok(chrome, 'Pass an absolute Chrome executable path');
const sha = html => createHash('sha256').update(html).digest('hex');
const spellings = ['required', 'disabled', 'checked', 'readonly', 'selected'];
const nodes = node => [node, ...(node.childNodes ?? []).flatMap(nodes)];
const attr = (node, name) => node.attrs?.find(item => item.name === name)?.value;
const shape = node => [node.nodeName, node.value ?? null,
    node.attrs?.map(({name, value}) => [name, spellings.includes(name) ? 'present' : value]) ?? [],
    (node.childNodes ?? []).map(shape)];
const trees = [literal, booleans].map(html => parse(html, { scriptingEnabled: false }));
assert.deepEqual(shape(trees[0]), shape(trees[1]));
const formNodes = nodes(trees[0]);
for (const [field, attrName, value] of [
    ['required', 'required', ''], ['disabled', 'disabled', 'disabled'],
    ['checked', 'checked', 'checked'], ['readonly', 'readonly', '']
]) {
    const fieldNode = formNodes.find(node => attr(node, 'name') === field);
    assert.equal(attr(fieldNode, attrName), value);
}
assert.equal(attr(formNodes.find(node => node.nodeName === 'option' && attr(node, 'value') === 'b'), 'selected'), 'selected');
assert.equal(attr(formNodes.find(node => attr(node, 'name') === 'readonly'), 'value'), '"<marker> &copy;');
assert.equal(formNodes.find(node => node.nodeName === 'textarea').childNodes[0].value, '\n<marker> &copy;');
assert.equal(formNodes.filter(node => ['marker', 'script'].includes(node.nodeName)).length, 0);

const received = [];
const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/receipt') {
        received.push([...url.searchParams]);
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('received');
        return;
    }
    const html = url.pathname === '/literal' ? literal : url.pathname === '/boolean' ? booleans : null;
    res.writeHead(html === null ? 404 : 200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; form-action 'self'; script-src 'none'"
    });
    res.end(html === null ? 'not found' : '<!doctype html><meta charset="utf-8">' + html);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
let browser;
const states = [];
try {
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true, headless: true });
    const context = await browser.newContext({ javaScriptEnabled: false });
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await context.newPage();
    for (const path of ['/literal', '/boolean']) {
        await page.goto(origin + path);
        const state = await page.locator('form').evaluate(form => ({
            required: form.elements.required.required,
            disabled: form.elements.disabled.disabled,
            checked: form.elements.checked.checked,
            readonly: form.elements.readonly.readOnly,
            readonlyValue: form.elements.readonly.value,
            choice: form.elements.choice.value,
            optional: [form.elements.optional.required, form.elements.optional.disabled, form.elements.optional.readOnly],
            unchecked: form.elements.unchecked.checked,
            other: form.elements.other.value,
            note: form.elements.note.value,
            valid: form.checkValidity(),
            unexpected: form.querySelectorAll('script, marker, [onerror]').length
        }));
        assert.deepEqual(state, {
            required: true, disabled: true, checked: true, readonly: true, readonlyValue: '"<marker> &copy;',
            choice: 'b', optional: [false, false, false], unchecked: false, other: 'b',
            note: '\n<marker> &copy;', valid: false, unexpected: 0
        });
        states.push(state);
        const n = received.length;
        await page.getByRole('button', { name: 'Send' }).click();
        assert.equal(page.url(), origin + path);
        assert.equal(received.length, n);
        await page.locator('[name=required]').fill('filled <&>');
        await page.locator('[name=optional]').fill('edited');
        assert.equal(await page.locator('[name=readonly]').isEditable(), false);
        assert.equal(await page.locator('[name=disabled]').isEnabled(), false);
        await Promise.all([page.waitForURL(origin + '/receipt?*'), page.getByRole('button', { name: 'Send' }).click()]);
        assert.deepEqual(received.at(-1), [
            ['required', 'filled <&>'], ['checked', 'yes'], ['readonly', '"<marker> &copy;'],
            ['choice', 'b'], ['optional', 'edited'], ['other', 'b'], ['note', '\r\n<marker> &copy;']
        ]);
    }
    await context.close();
    console.log(JSON.stringify({
        chrome: browser.version(), literal: { bytes: Buffer.byteLength(literal), sha256: sha(literal) },
        shorthand: { bytes: Buffer.byteLength(booleans), sha256: sha(booleans) },
        parser: 'identical tree after normalizing boolean spelling', states, received
    }, null, 2));
} finally {
    await browser?.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
}
