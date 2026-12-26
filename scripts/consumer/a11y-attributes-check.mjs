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
