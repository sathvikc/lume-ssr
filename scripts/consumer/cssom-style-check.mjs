import assert from 'node:assert/strict';
import { format } from './cssom-style.js';
assert.equal(format.alias,'float: right');
assert.equal(format.literal,'float: right');
assert.equal(format.helper,'css-float');
assert.equal(format.custom,'--cssFloat: left; --CssFloat: right');
assert.equal(format.invalidValues,'color: null; width: undefined');
assert.equal(format.invalidName,'css-float&quot; data-extra=&quot;x: right&quot;&amp;');
