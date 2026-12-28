import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import assert from 'node:assert/strict';

function stats(bytes) {
    assert(!bytes.toString().includes('<script'));
    return {
        bytes: bytes.length,
        gzip: gzipSync(bytes).length,
        brotli: brotliCompressSync(bytes).length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        scripts: 0
    };
}
const server = spawn(process.execPath, ['server.mjs'], { stdio: ['ignore', 'pipe', 'pipe'] });
try {
    const [line] = await once(server.stdout, 'data');
    const origin = 'http://127.0.0.1:' + String(line).trim().slice(5);
    const staticResponse = await fetch(origin);
    assert.equal(staticResponse.status, 200);
    const staticBytes = Buffer.from(await staticResponse.arrayBuffer());

    const stream = await fetch(origin + '/stream?key=size');
    assert.equal(stream.status, 200);
    const reader = stream.body.getReader();
    const first = await reader.read();
    assert(!first.done && !Buffer.from(first.value).toString().includes('late-status'));
    const released = await fetch(origin + '/release?key=size');
    assert.equal(released.status, 204);
    const parts = [Buffer.from(first.value)];
    for (;;) {
        const next = await reader.read();
        if (next.done) break;
        parts.push(Buffer.from(next.value));
    }
    const output = Buffer.concat(parts);
    assert(output.toString().includes('Inventory check complete.'));
    console.log(JSON.stringify({
        node: process.version,
        static: stats(staticBytes),
        stream: stats(output),
        firstReadBytes: first.value.length,
        contentSecurityPolicy: stream.headers.get('content-security-policy')
    }, null, 2));
} finally {
    server.kill();
    await once(server, 'exit');
}
