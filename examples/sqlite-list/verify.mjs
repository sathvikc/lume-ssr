import assert from 'node:assert/strict';
import { get } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { startSqliteList } from './server.mjs';

async function until(condition) {
    for (let i = 0; i < 200; i++) {
        if (condition()) return;
        await delay(10);
    }
    assert.fail('Timed out waiting for local request state');
}

const app = await startSqliteList({ wait: 250 });
try {
    assert.equal(app.runs.length, 0);
    assert.equal((await fetch(app.origin, { method: 'HEAD' })).status, 200);
    assert.equal((await fetch(app.origin + '/?q=a&q=b')).status, 400);
    assert.equal((await fetch(app.origin, { method: 'POST' })).status, 405);
    assert.equal((await fetch(app.origin + '/missing')).status, 404);
    assert.equal(app.runs.length, 0);

    const response = await fetch(app.origin);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-security-policy'), /script-src 'none'/);
    const html = await response.text();
    assert.match(html, /Tea &amp; coffee/);
    assert.match(html, /Filter &lt;fine&gt;<\/th><td>Stock unavailable/);
    assert.match(html, /Gloves<\/th><td>0/);
    assert.match(html, /&lt;script&gt;not code&lt;\/script&gt;/);
    assert.doesNotMatch(html, /<script|data-lume-boundary/);
    assert.deepEqual([...html.matchAll(/data-row="(\d+)"/g)].map(x => +x[1]), [1, 2, 3, 4]);
    assert.equal(app.runs[0].listQueries, 1);
    assert.equal(app.runs[0].finished.at(-1), 1);
    assert.equal(app.runs[0].closed, true);

    const literal = new URL('/?q=' + encodeURIComponent("' OR 1=1 --"), app.origin);
    const none = await fetch(literal);
    assert.equal(none.status, 200);
    assert.match(await none.text(), /0 matching supplies/);
    assert.deepEqual(app.runs[1].detailQueries, []);
    assert.equal(app.runs[1].closed, true);

    // Real socket cancellation after the list and scheduled wait, before SQL detail.
    const req = get(app.origin);
    req.on('error', () => {}); // Expected local socket destruction.
    await until(() => app.runs[2]?.scheduled.length === 4);
    assert.deepEqual(app.runs[2].detailQueries, []);
    req.destroy();
    await until(() => app.runs[2].closed);
    assert.equal(app.runs[2].disconnected, true);
    assert.equal(app.runs[2].complete, false);
    assert.deepEqual(app.runs[2].detailQueries, []);

    // Cancel again after the three faster sibling queries actually completed.
    const later = get(app.origin);
    later.on('error', () => {});
    await until(() => app.runs[3]?.detailQueries.length === 3);
    later.destroy();
    await until(() => app.runs[3].closed);
    assert.equal(app.runs[3].disconnected, true);
    assert.equal(app.runs[3].complete, false);
    assert.deepEqual(app.runs[3].detailQueries.slice().sort(), [2, 3, 4]);

    // Another request can still use its own handle after cancellation.
    const after = await fetch(app.origin + '/?q=gloves');
    assert.equal(after.status, 200);
    assert.match(await after.text(), /Gloves<\/th><td>0/);
    assert.deepEqual(app.runs[4].detailQueries, [3]);
    assert.equal(app.runs[4].closed, true);
    console.log('SQLite list: real HTTP, independent missing stock, escaped names, order, parameter binding and cooperative disconnect passed');
} finally {
    await app.close();
}
