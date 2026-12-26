import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { request } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';
import { createReport, startServer, shell, footer } from './server.mjs';
import { orderedWindow } from './rows.mjs';

const rows = [
    'Tea &amp; coffee', '&lt;Seasonal&gt;', 'Rice', 'Café', 'Mango 🥭', 'Oats',
    'A &quot;quote&quot;', 'Bread', 'Apples', 'Pears', 'Beans', 'Lentils'
].map((name, i) => '<li data-id="' + i + '">' + name + ': ' + (20 + i) + '</li>');
// Quotes in text are escaped by the installed renderer too.
const expected = shell + rows.join('') + footer;
const decoder = new TextDecoder();
const limits = { sequential: 1, bounded: 3, eager: 12 };
const evidence = {};
const timings = [];
async function until(condition) {
    const deadline = performance.now() + 5000;
    while (!condition()) {
        if (performance.now() > deadline) throw Error('Timed out waiting for test condition');
        await wait(2);
    }
}
function stats(report) {
    const { completionOrder, ...rest } = report.stats;
    return rest;
}
function assertReleased(report) {
    assert.equal(report.stats.live, 0);
    assert.equal(report.stats.released, 1);
    assert.equal(report.stats.started, report.stats.finished + report.stats.failed + report.stats.aborted);
}

// Direct reader: shell is lazy, pause protects the preparation window,
// and cancellation before another pull does not start more work.
{
    const report = createReport('bounded', 'pause');
    const reader = report.response().body.getReader();
    await wait(5);
    assert.equal(report.stats.opened, 0);
    assert.equal(decoder.decode((await reader.read()).value), shell);
    assert.equal(report.stats.opened, 0);
    assert.equal(decoder.decode((await reader.read()).value), rows[0]);
    await until(() => report.stats.live === 0);
    assert.equal(report.stats.started, 3);
    assert.equal(report.stats.yielded, 1);
    await wait(25);
    assert.equal(report.stats.started, 3);
    evidence.paused = stats(report);
    assert.equal(decoder.decode((await reader.read()).value), rows[1]);
    assert.equal(report.stats.started, 4);
    await reader.cancel();
    await report.done;
    assertReleased(report);
    assert.equal(report.stats.aborted, 1);
    evidence.pausedCancel = stats(report);
}
{
    const report = createReport('bounded');
    const reader = report.response().body.getReader();
    await reader.read();
    await reader.cancel();
    assert.equal(report.stats.opened, 0);
    assert.equal(report.stats.started, 0);
    evidence.shellOnly = stats(report);
}
// A later task rejects before the held first row. Strict unhandled-rejection
// mode would terminate the process if it were not observed immediately.
for (const cancel of [false, true]) {
    const report = createReport('bounded', 'rejection');
    const reader = report.response().body.getReader();
    await reader.read();
    const first = reader.read();
    await until(() => report.stats.failed === 1 && report.stats.finished === 1);
    assert.equal(report.stats.yielded, 0);
    assert.equal(report.stats.started, 3);
    if (cancel) {
        await reader.cancel();
        assert.equal((await first).done, true);
    } else {
        report.releaseGate();
        assert.equal(decoder.decode((await first).value), rows[0]);
        await assert.rejects(reader.read(), /Detail unavailable/);
    }
    await report.done;
    assertReleased(report);
    evidence[cancel ? 'discardedRejection' : 'orderedRejection'] = stats(report);
}
{
    const work = new AbortController();
    const cursor = orderedWindow([1, 2], id => {
        if (id === 1) throw Error('sync failure');
        return id;
    }, work.signal, 2);
    await assert.rejects(cursor.next(), /sync failure/);
    await assert.rejects(orderedWindow([], () => 0, work.signal, 0).next(), RangeError);
    work.abort(Error('pre-aborted'));
    await assert.rejects(orderedWindow([1], () => { throw Error('must not start'); }, work.signal).next(), /pre-aborted/);
}

const server = await startServer();
function fetchHttp(path, { method = 'GET', disconnect = 0 } = {}) {
    const started = performance.now();
    return new Promise((resolve, reject) => {
        let firstShell, firstRow, body = '', received = false;
        const req = request(server.origin + path, { method }, response => {
            received = true;
            response.setEncoding('utf8');
            response.on('data', chunk => {
                body += chunk;
                if (firstShell === undefined && body.includes(shell)) {
                    firstShell = performance.now() - started;
                }
                if (firstRow === undefined && body.includes('</li>')) firstRow = performance.now() - started;
                if (disconnect && body.includes(shell)) {
                    until(() => server.runs.at(-1).stats.started === disconnect)
                        .then(() => req.destroy(), reject);
                }
            });
            function finish() {
                resolve({ status: response.statusCode, body, complete: response.complete, headers: response.headers,
                    shellMs: firstShell, rowMs: firstRow, totalMs: performance.now() - started });
            }
            response.on('end', finish);
            response.on('close', finish);
            response.on('error', () => {}); // Expected truncated/aborted body in negative controls.
        });
        req.on('error', error => { if (!received) reject(error); });
        req.setTimeout(5000, () => req.destroy(Error('HTTP test timed out')));
        req.end();
    });
}
try {
    // Rotate the order across three trials; raw timings are illustrative only.
    for (const modes of [
        ['sequential', 'bounded', 'eager'],
        ['bounded', 'eager', 'sequential'],
        ['eager', 'sequential', 'bounded']
    ]) {
        for (const mode of modes) {
            const result = await fetchHttp('/?mode=' + mode);
            const report = server.runs.at(-1);
            await report.done;
            assert.equal(result.status, 202);
            assert.equal(result.complete, true);
            assert.equal(result.body, expected);
            assert.match(result.headers['content-security-policy'], /script-src 'none'/);
            assert.doesNotMatch(result.body, /<script|data-lume-boundary/);
            assertReleased(report);
            assert.equal(report.stats.peak, limits[mode]);
            assert.equal(report.stats.maxAhead, limits[mode]);
            assert.equal(report.stats.started, 12);
            assert.equal(report.stats.yielded, 12);
            assert.equal(report.stats.aborted, 0);
            assert.equal(report.stats.failed, 0);
            if (mode !== 'sequential') assert.ok(report.stats.completionOrder.indexOf(1) < report.stats.completionOrder.indexOf(0));
            assert.ok(result.shellMs <= result.rowMs);
            assert.ok(result.rowMs <= result.totalMs);
            evidence[mode] = stats(report);
            timings.push({ mode, shellMs: +result.shellMs.toFixed(1), rowMs: +result.rowMs.toFixed(1), totalMs: +result.totalMs.toFixed(1) });
        }
    }
    const before = server.runs.length;
    for (const mode of Object.keys(limits)) {
        const head = await fetchHttp('/?mode=' + mode, { method: 'HEAD' });
        assert.equal(head.status, 202);
        assert.equal(head.body, '');
        assert.equal(head.complete, true);
    }
    assert.equal(server.runs.length, before);
    evidence.head = { responses: 3, created: 0 };
    evidence.httpDisconnect = {};
    for (const mode of Object.keys(limits)) {
        const disconnected = await fetchHttp('/?mode=' + mode + '&scenario=disconnect', { disconnect: limits[mode] });
        const canceled = server.runs.at(-1);
        await canceled.done;
        assert.equal(disconnected.status, 202);
        assert.equal(disconnected.complete, false);
        assert.equal(disconnected.body, shell);
        assertReleased(canceled);
        assert.equal(canceled.stats.started, limits[mode]);
        assert.equal(canceled.stats.aborted, limits[mode]);
        assert.equal(canceled.stats.yielded, 0);
        evidence.httpDisconnect[mode] = stats(canceled);
    }
    const failure = await fetchHttp('/?mode=bounded&scenario=failure');
    const failed = server.runs.at(-1);
    await failed.done;
    assert.equal(failure.status, 202);
    assert.equal(failure.complete, false);
    assert.equal(failure.body, shell + rows.slice(0, 3).join(''));
    assert.equal(failed.stats.failed, 1);
    assert.equal(failed.stats.aborted, 2);
    assertReleased(failed);
    evidence.httpLateFailure = stats(failed);
} finally {
    await server.close();
}
console.log(JSON.stringify({
    version: process.version,
    bytes: Buffer.byteLength(expected),
    sha256: createHash('sha256').update(expected).digest('hex'),
    evidence, timings
}, null, 2));
