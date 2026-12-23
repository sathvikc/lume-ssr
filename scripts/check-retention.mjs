// Optional V8 regression probe. Run with node --expose-gc scripts/check-retention.mjs.
// GC timing is engine dependent. Keep this separate from the portable suite.
import assert from 'node:assert/strict';
import { h, renderToStream, Suspense } from 'lume-ssr';

const turn = () => new Promise(resolve => setImmediate(resolve));
const refs = new Map();
const never = new Promise(() => {});

function handler(data) {
    refs.set('handler', new WeakRef(data));
    return () => data.message;
}

async function cancel(mode) {
    const { signal } = new AbortController();
    refs.set(mode, new WeakRef(signal));
    const reader = renderToStream(() => {
        if (mode === 'root') return never;
        if (mode === 'recovery') return h(Suspense, { onError: () => never }, Promise.reject('bad'));
        return h(Suspense, { onError: handler({ message: 'unreachable' }) }, never);
    }, {}, { signal }).getReader();
    if (mode !== 'root') await reader.read();
    const read = reader.read();
    await turn();
    await reader.cancel();
    assert.ok((await read).done);
}

for (const mode of ['root', 'boundary', 'recovery']) await cancel(mode);
for (let i = 0; i < 10; i++) {
    await turn();
    global.gc();
}
assert.deepEqual([...refs].filter(([, ref]) => ref.deref()).map(([key]) => key), []);
// Keep the application promise rooted across all collections.
assert.ok(never instanceof Promise);
console.log(process.version, 'cancelled render references released');
