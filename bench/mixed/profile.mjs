// Focused diagnostic, not another timing ranking.
import { load } from './adapters.mjs';
import { render, variants } from './build/workloads.js';
const { factory, finish } = await load('lume');
let bytes = 0;
for (let i = 0; i < 80000; i++) bytes += Buffer.byteLength(finish(render(factory, 'docs', i % variants)));
console.log('rendered bytes', bytes);
