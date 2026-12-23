// Run in a separate process. Count attempted writes, including any rejected
// by the controller. This does not measure the size of retained JS strings.
import { pathToFileURL } from 'node:url';

const { h, renderToStream, Suspense } = await import(
    process.argv[2] ? pathToFileURL(process.argv[2]) : '../src/index.js'
);
const turn = () => new Promise(resolve => setImmediate(resolve));
const proto = ReadableStreamDefaultController.prototype;
const enqueue = proto.enqueue;
let writes = 0, bytes = 0;
proto.enqueue = function (chunk) {
    writes++;
    bytes += chunk.byteLength;
    return enqueue.call(this, chunk);
};

try {
    const reader = renderToStream(() => Array.from({ length: 256 }, (_, i) =>
        h(Suspense, {}, Promise.resolve(i + 'x'.repeat(64 * 1024)))
    )).getReader();
    await turn();
    console.log('unread', writes, bytes);
    await reader.read();
    await turn();
    console.log('shell', writes, bytes);
    for (let i = 0; i < 8; i++) {
        await reader.read();
        await turn();
    }
    console.log('shell + 8', writes, bytes);
    await reader.cancel();
} finally {
    proto.enqueue = enqueue;
}
