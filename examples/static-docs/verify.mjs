import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { prepareSite } from './build-site.mjs';

const read = source => readFile(new URL('./content' + source, import.meta.url), 'utf8');
const root = await prepareSite();
const sub = await prepareSite({ base: '/project/docs' });
assert.equal(root.length, 3);
const overview = root[0].html;
assert.match(overview, /^<!DOCTYPE html>/i);
assert.match(overview, /<title>Overview &amp; goals \| Field notes<\/title>/);
assert.match(overview, /content="Read the guide &amp; learn the layout\."/);
assert.match(overview, /href="\/guide\/setup\/#user-content-install"/);
assert.match(overview, /href="\/reference\/#user-content-links"/);
assert.match(overview, /src="\/assets\/pages.svg"/);
assert.match(overview, /&#x3C;p>Hello &#x3C;strong>world&#x3C;\/strong>&#x3C;\/p>/);
assert.match(root[1].html, /id="user-content-install-1"/);
assert.match(root[2].html, /href="\/guide\/setup\/#user-content-install-1"/);
for (const { html } of [...root, ...sub]) {
    assert.match(html, /<html lang="en" dir="ltr" data-theme="light">/);
    assert.match(html, /<body class="docs">/);
    assert.doesNotMatch(html, /<script\b|<iframe\b|<object\b|\[object Promise\]/i);
    assert.equal((html.match(/aria-current="page"/g) || []).length, 1);
}
assert.match(sub[0].html, /href="\/project\/docs\/guide\/setup\/#user-content-install"/);
assert.match(sub[1].html, /src="\/project\/docs\/assets\/pages.svg"/);
assert.match(sub[2].html, /href="https:\/\/html.spec.whatwg.org\/"/);

for (const invalid of [
    '[gone](missing.md)',
    '[bad heading](guide/setup.md#not-there)',
    '![gone](assets/missing.png)',
    '[unsafe](javascript:alert%281%29)',
    '[unsafe](data:text/html;base64,AAAA)',
    '[unsafe](//evil.example.invalid/)',
    '[ambiguous](https:example.invalid)',
    '[ambiguous](http:example.invalid)',
    '[ambiguous](https:/example.invalid)',
    '[ambiguous](https:///example.invalid)',
    '[ambiguous](https:%2f%2fexample.invalid)',
    '[entity encoded](https&#58;example.invalid)',
    '[invalid host](https://%2fexample.invalid)',
    '[missing host](https://?q=1)',
    '![remote](https://evil.example.invalid/pixel.png)',
    '[bad encoding](guide%2fsetup.md)'
]) {
    await assert.rejects(prepareSite({ read: async source =>
        source === '/index.md' ? invalid : read(source)
    }), /Broken or unsafe URL/, invalid);
}
const external = await prepareSite({ read: async source => source === '/index.md'
    ? '[external](https://example.invalid/path?q=1#section) [mail](mailto:person@example.invalid)'
    : '## Safe' });
assert.match(external[0].html, /href="https:\/\/example.invalid\/path\?q=1#section"/);
assert.match(external[0].html, /href="mailto:person@example.invalid"/);

await assert.rejects(prepareSite({ base: '/project/../bad' }), /Base must/);

const injected = await prepareSite({ read: async source => source === '/index.md'
    ? '## __proto__\n\n<div id="content" onclick="alert(1)">bad</div>\n\n`<img src=x onerror=alert(1)>`'
    : '## Safe' });
assert.doesNotMatch(injected[0].html, /<div id="content"|<img[^>]+onerror=|<script\b/);
assert.match(injected[0].html, /id="user-content-proto"/);
assert.match(injected[0].html, /&#x3C;img src=x onerror=alert\(1\)>/);
console.log('Static docs: root and subpath, output, anchors, unsafe and broken URLs passed.');
