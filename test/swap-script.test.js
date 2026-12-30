import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { h, renderToStream, Suspense } from '../src/index.js';

// Runs the browser swap script that progressive streams emit against a small
// stand-in for the DOM, so a change to the script's selection or replacement
// logic fails here instead of only in a manual browser check.

async function collect(stream) {
    const decoder = new TextDecoder();
    let out = '';
    for await (const chunk of stream) out += decoder.decode(chunk, { stream: true });
    return out;
}

async function emittedScripts() {
    const Late = async () => h('span', null, 'late');
    const Page = () => h('main', null, h(Suspense, { fallback: h('p', null, 'wait') }, h(Late)));
    const html = await collect(renderToStream(Page));
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
    assert.equal(scripts.length, 2, html);
    assert.match(html, /<template data-lume-chunk="0"><span>late<\/span><\/template><script>\$lume\(0\)<\/script>/);
    return { define: scripts[0], swap: scripts[1] };
}

function element(selector) {
    const node = { selector, replacedWith: [], removed: 0 };
    node.matches = candidate => candidate === selector;
    node.replaceWith = (...nodes) => { node.replacedWith.push(nodes); };
    node.remove = () => { node.removed++; };
    return node;
}

function run({ placeholders, sibling }) {
    const { define, swap } = this;
    const document = {
        currentScript: null,
        querySelectorAll(selector) {
            assert.equal(selector, 'div[data-lume-boundary="0"]');
            return placeholders;
        }
    };
    const context = { document, window: {} };
    context.window = context;
    runInNewContext(define, context);
    document.currentScript = { previousElementSibling: sibling };
    runInNewContext(swap, context);
}

test('the swap script replaces the unique placeholder with the template that precedes it', async () => {
    const scripts = await emittedScripts();
    const placeholder = element('div');
    const template = element('template[data-lume-chunk="0"]');
    template.content = { fragment: true };
    run.call(scripts, { placeholders: [placeholder], sibling: template });
    assert.deepEqual(placeholder.replacedWith, [[template.content]]);
    assert.equal(template.removed, 1);
});

test('the swap script leaves duplicate placeholders alone but still removes its template', async () => {
    const scripts = await emittedScripts();
    const first = element('div');
    const second = element('div');
    const template = element('template[data-lume-chunk="0"]');
    template.content = { fragment: true };
    run.call(scripts, { placeholders: [first, second], sibling: template });
    assert.deepEqual(first.replacedWith, []);
    assert.deepEqual(second.replacedWith, []);
    assert.equal(template.removed, 1);
});

test('the swap script ignores a preceding element that is not its own template', async () => {
    const scripts = await emittedScripts();
    const placeholder = element('div');
    for (const sibling of [element('template[data-lume-chunk="1"]'), element('p'), null]) {
        run.call(scripts, { placeholders: [placeholder], sibling });
        if (sibling) assert.equal(sibling.removed, 0);
    }
    assert.deepEqual(placeholder.replacedWith, []);
});

test('the swap script defines $lume once per page', async () => {
    const { define } = await emittedScripts();
    const existing = () => 'kept';
    const context = { document: {}, window: { $lume: existing } };
    runInNewContext(define, context);
    assert.equal(context.window.$lume, existing);
});
