// Run against the exact installed package. Browser observer runs on Node 20+.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const [pkg, tools, browserPath, renderer = process.execPath, phase = 'candidate'] = process.argv.slice(2);
const { h, renderToString, renderToStream, renderSequence, enableA11yWarnings, disableA11yWarnings } =
    await import(pathToFileURL(resolve(pkg, 'src/index.js')));
const action = 'return false';
const hostile = 'return false; /* "><i data-inert> & */';
const click = 'this.dataset.clicked="yes"';
const cases = [
    ['div-lower', 'div', () => ({ onclick: action }), true],
    ['span-camel', 'span', () => ({ onClick: action }), true],
    ['upper-tag', 'DIV', () => ({ onclick: action }), true],
    ['mixed-tag', 'SpAn', () => ({ onClick: action }), true],
    ['upper-name', 'div', () => ({ ONCLICK: action }), true],
    ['mixed-name', 'span', () => ({ OnClIcK: action }), true],
    ['both-upper', 'SPAN', () => ({ ONCLICK: action }), true],
    ['empty', 'div', () => ({ onclick: '' }), true],
    ['whitespace', 'span', () => ({ onclick: ' \t' }), true],
    ['false', 'div', () => ({ onclick: false }), false],
    ['true', 'span', () => ({ onclick: true }), false],
    ['null', 'div', () => ({ onclick: null }), false],
    ['undefined', 'span', () => ({ onclick: undefined }), false],
    ['number', 'div', () => ({ onclick: 5 }), false],
    ['symbol', 'span', () => ({ onclick: Symbol('test') }), false],
    ['fn', 'div', () => ({ onclick() {} }), false],
    ['object', 'div', count => ({ onclick: { toString() { count.coerce++; return action; } } }), false],
    ['inherited', 'div', () => Object.create({ onclick: action }), false],
    ['non-enumerable', 'span', () => Object.defineProperty({}, 'onClick', { value: action }), false],
    ['omitted-first', 'div', () => ({ onclick: null, ONCLICK: action }), true],
    ['empty-first', 'span', () => ({ onclick: '', ONCLICK: action }), true],
    ['case-first', 'div', () => ({ ONCLICK: action, onclick: '' }), true],
    ['unknown-first', 'div', count => ({ get onclick() { count.reads++; return undefined; }, ONCLICK: action }), false],
    ['unknown', 'span', count => ({ get onclick() { return ++count.reads === 1 ? action : undefined; } }), false],
    ['unknown-next-string', 'div', count => ({ get onClick() { return ++count.reads === 1 ? undefined : action; } }), false],
    ['hostile', 'div', () => ({ OnClick: hostile }), true],
    ['invalid-unicode', 'span', () => ({ 'onclicK': action }), false],
    ['data', 'div', () => ({ 'data-onclick': action }), false],
    ['custom', 'action-card', () => ({ onclick: action }), false],
    ['role', 'div', () => ({ role: 'button', onclick: action }), true],
    ['native-button', 'button', () => ({ onclick: action }), false],
    ['native-input', 'input', () => ({ type: 'button', value: 'Action', onclick: action }), false],
    ['none', 'div', () => ({}), false]
];
// No spreading of attrs: inherited/non-enumerable descriptors must reach h intact.
async function emit(mode, enabled) {
    let active, counts, warnings = [];
    if (enabled) enableA11yWarnings(message => warnings.push({ id: active, message }));
    try {
        const make = () => cases.map(([id, tag, props]) => {
            active = id;
            const count = counts[id] = { reads: 0, coerce: 0 };
            const attrs = props(count);
            Object.defineProperty(attrs, 'id', { value: id, enumerable: true });
            return h(tag, attrs, 'Action');
        });
        counts = {};
        let html;
        if (mode === 'sync') html = await renderToString(make());
        else if (mode === 'resolved') html = await new Response(renderToStream(() => make(), { progressive: false })).text();
        else html = await new Response(renderSequence(() => (async function* () { yield* make(); })())).text();
        return { html, counts, warnings };
    } finally { disableA11yWarnings(); }
}
const modes = ['sync', 'resolved', 'ordered'];
const all = {};
for (const mode of modes) for (const enabled of [false, true]) all[mode + '/' + enabled] = await emit(mode, enabled);
if (phase === '--emit') { console.log(JSON.stringify(all)); process.exit(0); }
const generated = JSON.parse(execFileSync(renderer, [new URL(import.meta.url).pathname, pkg, tools, browserPath, renderer, '--emit'], { encoding: 'utf8' }));
assert.deepEqual(generated, all);
for (const mode of modes) for (const enabled of [false, true]) assert.deepEqual(all[mode + '/' + enabled], all['sync/' + enabled]);
const expected = cases.filter(c => c[3]).map(c => c[0]);
const actual = all['sync/true'].warnings.map(c => c.id);
const mismatch = { missed: expected.filter(id => !actual.includes(id)), false: actual.filter(id => !expected.includes(id)) };
const changes = cases.map(c => c[0]).filter(id => JSON.stringify(all['sync/true'].counts[id]) !== JSON.stringify(all['sync/false'].counts[id]));
if (phase === 'candidate') {
    assert.deepEqual(mismatch, { missed: [], false: [] });
    assert.deepEqual(changes, []);
    assert.equal(all['sync/true'].html, all['sync/false'].html);
} else {
    assert.ok(mismatch.missed.includes('upper-tag'));
    assert.ok(mismatch.false.includes('inherited'));
    assert.ok(changes.includes('unknown'));
    assert.notEqual(all['sync/true'].html, all['sync/false'].html);
}
const { chromium } = await import(pathToFileURL(resolve(tools, 'node_modules/playwright-core/index.mjs')));
const browser = await chromium.launch({ executablePath: browserPath, chromiumSandbox: true });
const safe = '<!doctype html><html lang="en"><body><div id="native-div" onclick="' + click.replaceAll('"', '&quot;') + '">Action</div><button id="native-button" onclick="' + click.replaceAll('"', '&quot;') + '">Action</button></body></html>';
const server = createServer((req, res) => {
    const key = req.url.slice(1);
    if (key === 'native' || key === 'safe-ssr') {
        // Only these two fixed local controls permit execution; never the diagnostic corpus.
        res.writeHead(200, { 'content-type': 'text/html; charset=UTF-8', 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'" });
        if (key === 'native') res.end(safe);
        else res.end('<!doctype html><html lang="en"><body>' + h('DIV', { id: 'native-div', OnClick: click }, 'Action') + h('button', { id: 'native-button', onclick: click }, 'Action') + '</body></html>');
    } else {
        res.writeHead(200, { 'content-type': 'text/html; charset=UTF-8', 'content-security-policy': "default-src 'none'; script-src 'none'" });
        res.end('<!doctype html><html lang="en"><body>' + all[key].html + '</body></html>');
    }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = 'http://127.0.0.1:' + server.address().port;
const dom = {}, controls = {};
try {
    for (const mode of modes) for (const enabled of [false, true]) {
        const key = mode + '/' + enabled;
        const page = await browser.newPage({ javaScriptEnabled: false });
        await page.goto(url + '/' + key);
        dom[key] = await page.evaluate(ids => ids.map(id => {
            const node = document.getElementById(id);
            return { id, tag: node.localName, onclick: node.getAttribute('onclick') };
        }), cases.map(c => c[0]));
        for (const [id, value] of [
            ['upper-tag', action], ['mixed-tag', action], ['upper-name', action],
            ['mixed-name', action], ['both-upper', action],
            ['empty-first', ''], ['case-first', action], ['omitted-first', action],
            ['unknown-first', action], ['inherited', null], ['non-enumerable', null],
            ['object', null], ['fn', null], ['invalid-unicode', null], ['hostile', hostile]
        ]) assert.equal(dom[key].find(row => row.id === id).onclick, value, id);
                assert.equal(await page.locator('[data-inert]').count(), 0);
        await page.close();
    }
    for (const key of ['native', 'safe-ssr']) {
        const page = await browser.newPage();
        await page.goto(url + '/' + key);
        const cdp = await page.context().newCDPSession(page);
        const { nodes } = await cdp.send('Accessibility.getFullAXTree');
        const button = nodes.find(n => n.role?.value === 'button' && n.name?.value === 'Action');
        assert.ok(button);
        await page.keyboard.press('Tab');
        const focused = await page.evaluate(() => document.activeElement.id);
        assert.equal(focused, 'native-button');
        await page.keyboard.press('Enter');
        assert.equal(await page.locator('#native-button').getAttribute('data-clicked'), 'yes');
        assert.equal(await page.locator('#native-div').getAttribute('data-clicked'), null);
        await page.locator('#native-div').click();
        assert.equal(await page.locator('#native-div').getAttribute('data-clicked'), 'yes');
        controls[key] = { focus: focused, buttonName: button.name.value, buttonRole: button.role.value, divPointer: true, buttonKeyboard: true };
        await page.close();
    }
    assert.deepEqual(controls.native, controls['safe-ssr']);
} finally { await browser.close(); await new Promise(r => server.close(r)); }
for (const mode of modes) {
    const off = dom[mode + '/false'], on = dom[mode + '/true'];
    assert.deepEqual(off, dom['sync/false']);
    assert.deepEqual(on, dom['sync/true']);
    if (phase === 'candidate') assert.deepEqual(on, off);
    else assert.notEqual(on.find(c => c.id === 'unknown').onclick, off.find(c => c.id === 'unknown').onclick);
}
const sha = value => createHash('sha256').update(value).digest('hex');
console.log(JSON.stringify({ node: execFileSync(renderer,['--version'],{encoding:'utf8'}).trim(), chrome: browser.version(), phase, expected, actual, mismatch, changes,
    renders: Object.fromEntries(Object.entries(all).map(([key, value]) => [key, { bytes: Buffer.byteLength(value.html), sha256: sha(value.html), counts: value.counts, warnings: value.warnings }])),
    dom, controls }, null, 2));
