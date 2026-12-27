import assert from 'node:assert/strict';
import { failingList, validList } from './view.js';

const primary = Error('row validation failed');
const secondary = Error('secondary renderer rejection');
let release;
const gate = new Promise(resolve => { release = resolve; });
const trace = { calls:0, getterReads:0, lazyReads:0 };
assert.deepEqual(validList(), {sync:'<li>Tea &amp; coffee</li><li>&lt;data&gt;</li>',calls:['Tea & coffee','<data>']});
assert.throws(()=>failingList('mapper',gate,primary,secondary,Promise.resolve('<li>Other</li>'),trace), error=>error===primary);
console.log(JSON.stringify({primary:true,...trace}));
release();
await new Promise(resolve=>setTimeout(resolve,20));
assert.deepEqual(trace,{calls:2,getterReads:0,lazyReads:0});
console.log(JSON.stringify({settled:true,...trace}));
