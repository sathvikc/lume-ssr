import assert from 'node:assert/strict';
import { probe } from './a11y-attributes.js';

const { html, warnings } = await probe();
const missing = ['img-undefined', 'img-null', 'img-false', 'img-inherited', 'img-hidden-prop',
    'img-upper-tag', 'frame-undefined', 'frame-null', 'frame-false', 'frame-upper-tag',
    'link-undefined', 'link-null', 'link-false', 'link-upper-tag'];
assert.deepEqual(Object.keys(warnings).filter(id => warnings[id].length), missing);
assert.ok(missing.every(id => warnings[id].length === 1));
assert.match(html, /aria-pressed="false"/);
assert.match(html, /aria-checked="mixed"/);
assert.match(html, /aria-hidden="true"/);

const { tabindexProbe } = await import('./a11y-attributes.js');
const focus = await tabindexProbe();
assert.equal(focus.disabled, focus.enabled);
assert.equal(focus.warnings.length, 2);
assert.match(focus.warnings[0], /Positive tabindex \(3\)/);
assert.match(focus.warnings[1], /Positive tabindex \(4\)/);

const { iframeTitleProbe } = await import('./a11y-attributes.js');
const frameTitles = await iframeTitleProbe();
assert.equal(frameTitles.disabled, frameTitles.enabled);
assert.equal(frameTitles.warnings.length, 5);
assert.ok(frameTitles.warnings.every(message => message.includes('non-empty title')));
