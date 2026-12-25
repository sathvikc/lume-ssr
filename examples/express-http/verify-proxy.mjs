import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { constants, gunzipSync } from 'node:zlib';
import { htmlResponse } from 'lume-ssr';
import { createApp } from './build/app.js';
import { within, request, verifyDocument } from './verify-http-client.mjs';

assert(process.argv[2], 'Supply a local Caddy 2.11.9 executable');
const executable = resolve(process.argv[2]);
const version = spawnSync(executable, ['version'], { encoding: 'utf8' });
assert.equal(version.status, 0, version.stderr);
assert.match(version.stdout, /^v2\.11\.9\b/);
console.log(version.stdout.trim());

function deferred() {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}
function origin(mode) {
    const states = new Map();
    function start(queue, incremental = false) {
        const item = { raw: [], written: deferred(), work: deferred(), finished: deferred(), settled: false, incremental };
        states.set(queue, item);
        return item;
    }
    const app = createApp({
        compressionMode: mode,
        prepare(queue) {
            if (queue === 'early') return Promise.reject(new Error('Private preflight failure'));
            return queue;
        },
        load(queue, signal) {
            const item = states.get(queue);
            assert(item, 'unexpected synthetic request: ' + queue);
            item.signal = signal;
            const result = deferred();
            item.resolve = label => result.resolve([{ label, count: 3 }]);
            item.reject = result.reject;
            const abort = () => {
                item.cancelReason = signal.reason;
                result.reject(signal.reason);
            };
            signal.addEventListener('abort', abort, { once: true });
            if (signal.aborted) abort();
            return result.promise.finally(() => {
                signal.removeEventListener('abort', abort);
                item.settled = true;
                item.work.resolve();
            });
        },
        recover(error) {
            if (error.message === 'fatal') throw error;
            return 'Unable to load counts.';
        }
    });
    app.set('env', 'test');
    // Observe actual origin writes, including coded bytes after compression.
    // Forward unchanged to the original HTTP response implementation.
    const server = createServer((req, res) => {
        const queue = new URL(req.url, 'http://127.0.0.1').searchParams.get('queue');
        const item = states.get(queue);
        if (item) {
            if (item.incremental) res.setHeader('Incremental', '?1');
            const write = res.write;
            res.write = function (chunk, ...args) {
                item.raw.push(Buffer.from(chunk, typeof args[0] === 'string' ? args[0] : undefined));
                item.written.resolve();
                return write.call(this, chunk, ...args);
            };
            res.once('finish', () => item.finished.resolve('finished'));
            res.once('close', () => item.finished.resolve(res.writableFinished ? 'finished' : 'closed'));
        }
        app(req, res);
    });
    server.listen(0, '127.0.0.1');
    return { mode, states, start, server, async address() {
        if (!server.listening) await once(server, 'listening');
        return '127.0.0.1:' + server.address().port;
    } };
}
const origins = { off: origin('off'), default: origin('default'), flush: origin('flush') };
const temp = await mkdtemp(join(tmpdir(), 'lume-ssr-proxy-'));
let proxy;
let proxyLog = '';
let proxyExit;

function shellVisible(html) {
    return html.includes('Loading counts…') && html.includes('</script>');
}
function originShell(item, gzip) {
    const raw = Buffer.concat(item.raw);
    return shellVisible(gzip
        ? gunzipSync(raw, { finishFlush: constants.Z_SYNC_FLUSH }).toString('utf8')
        : raw.toString('utf8'));
}
const route = queue => '/report?queue=' + encodeURIComponent(queue);
const cases = [
    { name: 'direct', source: 'off', encoding: 'identity', early: true, originEarly: true },
    { name: 'default', source: 'off', encoding: 'identity', early: true, originEarly: true },
    { name: 'buffered', source: 'off', encoding: 'identity', early: false, originEarly: true },
    { name: 'low-latency', source: 'off', encoding: 'identity', early: true, originEarly: true },
    { name: 'gzip-default', source: 'default', encoding: 'gzip', early: false, originEarly: false },
    { name: 'gzip-flush', source: 'flush', encoding: 'gzip', early: true, originEarly: true },
    { name: 'gzip-buffered', source: 'flush', encoding: 'gzip', early: false, originEarly: true }
];

try {
    const addresses = {};
    for (const [name, value] of Object.entries(origins)) addresses[name] = await value.address();
    // Reserve an ephemeral loopback port; release it just before the child starts.
    const reserve = createServer().listen(0, '127.0.0.1');
    await once(reserve, 'listening');
    const port = reserve.address().port;
    await new Promise(resolve => reserve.close(resolve));

    const proxyRoute = (name, source, extra = '') => `
    handle_path /${name}/* {
        reverse_proxy ${addresses[source]} {
            ${extra}
            transport http {
                compression off
            }
        }
    }`;
    const config = `
{
    admin off
    auto_https off
    persist_config off
}
http://127.0.0.1:${port} {
    bind 127.0.0.1
    respond /health "ready"
    ${proxyRoute('default', 'off')}
    ${proxyRoute('buffered', 'off', 'response_buffers 1MiB')}
    ${proxyRoute('buffered-named', 'off', 'response_buffers 1MiB\n            proxy_status_name lume-fixture')}
    ${proxyRoute('low-latency', 'off', 'flush_interval -1')}
    ${proxyRoute('gzip-default', 'default', 'flush_interval -1')}
    ${proxyRoute('gzip-flush', 'flush', 'flush_interval -1')}
    ${proxyRoute('gzip-buffered', 'flush', 'response_buffers 1MiB')}
}
`;
    const file = join(temp, 'Caddyfile');
    await writeFile(file, config);
    const env = { ...process.env, XDG_DATA_HOME: temp, XDG_CONFIG_HOME: temp };
    const checked = spawnSync(executable, ['validate', '--config', file, '--adapter', 'caddyfile'],
        { env, encoding: 'utf8' });
    assert.equal(checked.status, 0, checked.stderr + checked.stdout);
    const adapted = spawnSync(executable, ['adapt', '--config', file, '--adapter', 'caddyfile'],
        { env, encoding: 'utf8' });
    assert.equal(adapted.status, 0, adapted.stderr);
    const handlers = [];
    function inspect(value) {
        if (!value || typeof value !== 'object') return;
        if (value.handler === 'reverse_proxy') handlers.push(value);
        for (const child of Object.values(value)) inspect(child);
    }
    inspect(JSON.parse(adapted.stdout));
    assert.equal(handlers.length, 7);
    assert.equal(handlers.filter(h => h.flush_interval === -1).length, 3);
    assert.equal(handlers.filter(h => h.response_buffers === 1048576).length, 3);
    assert.equal(handlers.filter(h => h.proxy_status_name === 'lume-fixture').length, 1);
    proxy = spawn(executable, ['run', '--config', file, '--adapter', 'caddyfile'],
        { env, stdio: ['ignore', 'pipe', 'pipe'] });
    proxyExit = once(proxy, 'exit');
    for (const stream of [proxy.stdout, proxy.stderr]) stream.on('data', chunk => {
        proxyLog = (proxyLog + chunk.toString()).slice(-32000);
    });
    const endpoint = 'http://127.0.0.1:' + port;
    let ready = false;
    for (let i = 0; i < 100 && proxy.exitCode === null; i++) {
        try {
            const result = await fetch(endpoint + '/health', { signal: AbortSignal.timeout(250) });
            if (await result.text() === 'ready') { ready = true; break; }
        } catch {}
        await delay(30);
    }
    assert(ready, 'Caddy did not start: ' + proxyLog);
    const open = (test, queue, method = 'GET') => request(
        test.name === 'direct' ? 'http://' + addresses[test.source] : endpoint + '/' + test.name,
        route(queue), test.encoding, method
    );

    let normalized;
    const measurements = [];
    for (const test of cases) {
        const item = origins[test.source].start('same');
        const gzip = test.encoding === 'gzip';
        let opened, rawSeen = false;
        const opening = open(test, 'same').then(client => {
            opened = client;
            client.receivedRaw.then(() => { rawSeen = true; });
            return client;
        });
        opening.catch(() => {});
        await within(item.written.promise, 'origin write ' + test.name);
        if (test.originEarly) {
            // Start the negative buffering observation only after origin
            // bytes already decode to the complete shell.
            const deadline = Date.now() + 5000;
            while (!originShell(item, gzip) && Date.now() < deadline) await delay(5);
            assert(originShell(item, gzip), test.name + ' origin delivered shell');
        }
        if (test.early) {
            const client = await opening;
            const html = await within(client.shell, 'decoded shell ' + test.name);
            assert.doesNotMatch(html, /data-lume-chunk="0"/);
        } else {
            if (!test.originEarly) {
                // Prove the client really received coded bytes, not just
                // a proxy that has yet to respond.
                const client = await opening;
                await within(client.receivedRaw, 'coded origin bytes ' + test.name);
            }
            await delay(200);
        }
        assert.equal(item.settled, false, test.name + ' data still pending');
        assert.equal(originShell(item, gzip), test.originEarly, test.name + ' origin decoded shell');
        assert.equal(opened?.sawShell() ?? false, test.early, test.name + ' downstream decoded shell');
        const proxyBuffers = test.name === 'buffered' || test.name === 'gzip-buffered';
        assert.equal(!!opened, !proxyBuffers, test.name + ' downstream headers');
        assert.equal(rawSeen, !proxyBuffers, test.name + ' downstream coded bytes');
        const observation = {
            route: test.name, encoding: test.encoding,
            originShell: originShell(item, gzip), headers: !!opened,
            codedBytes: rawSeen, decodedShell: opened?.sawShell() ?? false
        };
        item.resolve('Results & <done>');
        const client = await opening;
        const result = await within(client.done, 'complete body ' + test.name);
        const html = verifyDocument(client, result, gzip, undefined, true);
        normalized ??= html;
        assert.equal(html, normalized);
        observation.finalBytes = result.raw.length;
        assert.equal(Buffer.byteLength(result.html), 896);
        measurements.push(observation);
    }
    console.table(measurements);

    // RFC 10036 is an application-owned opt-in, not a renderer default.
    const hinted = htmlResponse(() => 'ready', { headers: { Incremental: '?1' } });
    assert.equal(hinted.headers.get('incremental'), '?1');
    assert.equal(await hinted.text(), 'ready');
    const ordinary = htmlResponse(() => 'ready');
    assert.equal(ordinary.headers.has('incremental'), false);
    await ordinary.text();

    const accepted = origins.off.start('same', true);
    const forwarded = await open(cases.find(item => item.name === 'default'), 'same');
    await within(forwarded.shell, 'hinted shell');
    assert.equal(forwarded.response.headers.incremental, '?1');
    assert.equal(accepted.settled, false);
    accepted.resolve('Results & <done>');
    assert.equal(verifyDocument(forwarded, await within(forwarded.done, 'hinted body'), false, undefined, true), normalized);
    console.log('Incremental: ?1 through default Caddy: early shell and preserved response header.');

    for (const name of ['buffered', 'buffered-named']) {
        const denied = origins.off.start('same', true);
        const refused = await open({ name, source: 'off', encoding: 'identity' }, 'same');
        assert.equal(refused.response.statusCode, 501);
        if (name === 'buffered-named') {
            assert.match(refused.response.headers['proxy-status'], /^lume-fixture;\s*error=incremental_refused$/);
        } else assert.equal(refused.response.headers['proxy-status'], undefined);
        const refusal = await within(refused.done, 'incremental refusal');
        assert.doesNotMatch(refusal.html, /Loading counts|data-lume-boundary/);
        await within(denied.work.promise, 'refused upstream work stopped');
        assert.equal(denied.signal.aborted, true);
        assert.equal(denied.cancelReason, denied.signal.reason);
        console.log('Incremental: ?1 through ' + name + ': 501, no partial shell, upstream work canceled' +
            (name === 'buffered-named' ? '; named Proxy-Status incremental_refused.' : '; no Proxy-Status without name.'));
    }

    // Both real proxy routes preserve the HTTP error boundary and CSP behavior.
    for (const name of ['default', 'low-latency']) {
        const test = cases.find(item => item.name === name);
        const early = origins.off.start('early');
        const before = await open(test, 'early');
        assert.equal(before.response.statusCode, 500);
        assert.equal((await within(before.done, 'early error')).html, 'Unable to render report.');
        await within(early.work.promise, 'preflight work stopped');
        assert.equal(early.signal.aborted, true);

        const recovered = origins.off.start('recover');
        const good = await open(test, 'recover');
        await within(good.shell, 'recovery shell');
        recovered.reject(new Error('private detail'));
        const restored = await within(good.done, 'recovery body');
        verifyDocument(good, restored, false, 'Unable to load counts.', true);
        assert.doesNotMatch(restored.html, /private detail/);

        const fatal = origins.off.start('fatal');
        const late = await open(test, 'fatal');
        await within(late.shell, 'late shell');
        fatal.reject(new Error('fatal'));
        await assert.rejects(within(late.done, 'late body failure'), err => !err.message.startsWith('Timed out'));
        assert.equal(late.response.statusCode, 200);
        assert.equal(fatal.signal.aborted, true);

        const head = origins.off.start('head');
        const response = await open(test, 'head', 'HEAD');
        assert.equal(response.response.statusCode, 200);
        assert.equal((await within(response.done, 'HEAD')).raw.length, 0);
        assert.equal(head.signal, undefined);
    }

    // Check actual upstream cancellation rather than infer it from a flush
    // setting. Keep the cooperative backend load waiting until disconnect.
    for (const name of ['direct', 'default', 'low-latency']) {
        const test = cases.find(item => item.name === name);
        const item = origins.off.start('cancel');
        const client = await open(test, 'cancel');
        await within(client.shell, 'disconnect shell');
        const abort = once(item.signal, 'abort');
        client.response.destroy();
        await assert.rejects(within(client.done, 'client closed'), err => !err.message.startsWith('Timed out'));
        await within(abort, name + ' upstream abort');
        await within(item.work.promise, name + ' cooperative load stopped');
        assert.equal(item.cancelReason, item.signal.reason);
        console.log(name + ': client close reached upstream abort and canceled load.');
        await within(item.finished.promise, name + ' origin response ended');
    }

    const final = origins.flush.start('large');
    const large = await open(cases.find(item => item.name === 'gzip-flush'), 'large');
    await within(large.shell, 'large gzip shell');
    let seed = 0xabcdef01, text = '';
    for (let i = 0; i < 256 * 1024; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        text += String.fromCharCode(65 + ((seed >>> 24) % 26));
    }
    final.resolve(text);
    verifyDocument(large, await within(large.done, 'large gzip body'), true, text, true);
    assert.equal(final.signal.aborted, false);
    console.log('Real proxy controls: clean 500, safe late recoveries, fatal 200 body failures, HEAD without render, 256 KiB replacement and healthy follow-up.');
} finally {
    // Release synthetic pending work, then stop only our own local processes.
    for (const value of Object.values(origins)) for (const item of value.states.values()) {
        if (item.resolve && !item.settled) item.resolve('Stopped verification');
    }
    if (proxy && proxy.exitCode === null) {
        proxy.kill('SIGTERM');
        await within(proxyExit, 'Caddy exit');
    }
    for (const value of Object.values(origins)) {
        value.server.closeAllConnections();
        await new Promise(resolve => value.server.close(resolve));
    }
    await rm(temp, { recursive: true, force: true });
}
