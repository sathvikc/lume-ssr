import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

// Compile the installed package and the example, without Node polyfills.
const bundle = await build({
    entryPoints: ['probe.tsx'], bundle: true, platform: 'browser',
    format: 'esm', target: 'es2022', write: false, metafile: true
});
const inputs = Object.keys(bundle.metafile.inputs);
assert(inputs.some(path => path.includes('node_modules/lume-ssr/src/jsx-runtime.js')));
assert(inputs.every(path => path === 'worker.tsx' || path === 'probe.tsx' || path.startsWith('node_modules/lume-ssr/src/')));
assert(Object.values(bundle.metafile.outputs).every(output => output.imports.length === 0));
let outbound = 0;
const options = convertV4MiniflareOptions({
    modules: true, script: bundle.outputFiles[0].text,
    compatibilityDate: '2026-12-17',
    compatibilityFlags: ['no_nodejs_compat', 'no_nodejs_compat_v2'],
    host: '127.0.0.1', port: 0, cf: false,
    outboundService() { outbound++; throw new Error('Outbound fetch not permitted'); }
});
const logs = [];
const mf = new Miniflare({
    ...options, enableDevRegistry: false, telemetry: { enabled: false },
    handleStructuredLogs: log => logs.push(log.message)
});
try {
    const server = await mf.ready;
    const get = (path, init) => fetch(new URL(path, server), init);
    const environment = await (await get('/runtime')).json();
    assert.deepEqual(environment, { process: 'undefined', Buffer: 'undefined', signal: true });
    const query = '<script> & "tea"';
    const res = await get('/?q=' + encodeURIComponent(query));
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^text\/html/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.match(res.headers.get('content-security-policy'), /script-src 'none'/);
    const body = await res.text();
    assert.match(body, /^<!DOCTYPE html>/i);
    assert.match(body, /<label for="query">Filter<\/label>/);
    assert.match(body, /value="&lt;script&gt; &amp; &quot;tea&quot;"/);
    assert.match(body, /Filter: &lt;script&gt; &amp; &quot;tea&quot;/);
    assert.match(body, /Ready &amp; checked/);
    assert.doesNotMatch(body, /<script|Loading report|data-lume-boundary/);
    const notFound = await get('/missing');
    assert.equal(notFound.status, 404);
    assert.match(await notFound.text(), /<h1>Not found<\/h1>/);

    const streamed = await Promise.all([get('/progressive?q=first'), get('/progressive?q=second')]);
    const nonces = streamed.map(response => {
        const match = /script-src 'nonce-([^']+)'/.exec(response.headers.get('content-security-policy'));
        assert(match);
        return match[1];
    });
    assert.notEqual(nonces[0], nonces[1]);
    await Promise.all(streamed.map(async (response, i) => {
        const reading = response.body.getReader();
        const decoder = new TextDecoder();
        let shell = '';
        // HTTP may split the shell across chunks; the ordering matters, not
        // exactly how the transport divides the bytes.
        while (!shell.includes('Loading report')) {
            const chunk = await reading.read();
            assert(!chunk.done);
            shell += decoder.decode(chunk.value, { stream: true });
        }
        assert.match(shell, /Loading report/);
        assert.match(shell, new RegExp('Filter: ' + ['first', 'second'][i]));
        assert.doesNotMatch(shell, /data-lume-chunk="0"|Ready &amp; checked/);
        let rest = '';
        while (true) {
            const chunk = await reading.read();
            if (chunk.done) break;
            rest += decoder.decode(chunk.value, { stream: true });
        }
        rest += decoder.decode();
        assert.match(rest, /<template data-lume-chunk="0"><p>Ready &amp; checked<\/p><\/template>/);
        const scripts = [...(shell + rest).matchAll(/<script([^>]*)>/g)];
        assert.equal(scripts.length, 2);
        for (const script of scripts) assert.equal(script[1], ` nonce="${nonces[i]}"`);
    }));
    assert.deepEqual(await (await get('/probe')).json(), {
        shell: true, cancellation: true, abort: true, recovery: true
    });

    // Client-side HTTP cancellation: do not infer that the runtime delivered
    // request.signal's abort event just because the client stopped reading.
    const controller = new AbortController();
    const aborted = await get('/progressive?q=disconnect', { signal: controller.signal });
    const reading = aborted.body.getReader();
    const disconnectDecoder = new TextDecoder();
    let disconnectShell = '';
    while (!disconnectShell.includes('Loading report')) {
        const chunk = await reading.read();
        assert(!chunk.done);
        disconnectShell += disconnectDecoder.decode(chunk.value, { stream: true });
    }
    assert.doesNotMatch(disconnectShell, /<template data-lume-chunk="0"/);
    controller.abort();
    await assert.rejects(reading.read(), error => error.name === 'AbortError');
    const healthy = await get('/?q=after');
    assert.match(await healthy.text(), /Filter: after/);
    assert.equal(outbound, 0);
    // Report whether the simulator emitted the server-side event; do not
    // infer event delivery from the client's AbortError.
    await new Promise(resolve => setTimeout(resolve, 1000));
    const observed = logs.some(message => message.includes('local-ssr-abort-observed'));
    assert(logs.some(message => message.includes('local-ssr-probe-observed')));
    console.log('request.signal abort event observed in local logs:', observed);
    console.log('PASS: local workerd, packed TSX, buffered CSP, progressive nonce and request isolation, in-Worker cancel/abort/recovery, client disconnect');
} finally {
    await mf.dispose();
}
