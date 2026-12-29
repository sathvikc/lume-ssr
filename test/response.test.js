import test from 'node:test';
import assert from 'node:assert/strict';
import { h, htmlResponse, sequenceResponse } from '../src/index.js';

for (const [name, respond] of [
    ['htmlResponse', (init, render) => htmlResponse(render, init)],
    ['sequenceResponse', (init, render) => sequenceResponse(() => [render()].values(), init)]
]) {
    test(name + ' respects Fetch metadata on a Response without consuming it', async () => {
        const init = new Response('original', {
            status: 403, statusText: 'Denied',
            headers: { 'cache-control': 'private, no-store', 'content-security-policy': "script-src 'none'",
                'content-type': 'text/html' }
        });
        const result = respond(init, () => h('p', null, '<denied>'));
        assert.equal(result.status, 403);
        assert.equal(result.statusText, 'Denied');
        assert.equal(result.headers.get('cache-control'), 'private, no-store');
        assert.equal(result.headers.get('content-security-policy'), "script-src 'none'");
        assert.equal(result.headers.get('content-type'), 'text/html');
        assert.equal(await result.text(), '<p>&lt;denied&gt;</p>');
        assert.equal(await init.text(), 'original');
    });

    test(name + ' reads only the requested metadata once, including non-enumerable fields', async () => {
        const reads = [];
        const headers = new Headers({ 'x-policy': 'test' });
        class Policy {
            get headers() { reads.push('headers'); return headers; }
            get status() { reads.push('status'); return 202; }
        }
        const init = Object.defineProperties(new Policy(), {
            statusText: { get() { reads.push('statusText'); return 'Accepted'; } },
            other: { enumerable: true, get() { assert.fail('unrelated getter'); } }
        });
        const result = respond(init, () => 'ok');
        assert.deepEqual(reads, ['headers', 'status', 'statusText']);
        assert.equal(result.status, 202);
        assert.equal(result.statusText, 'Accepted');
        assert.equal(result.headers.get('x-policy'), 'test');
        assert.equal(result.headers.get('content-type'), 'text/html; charset=utf-8');
        assert.equal(headers.has('content-type'), false);
        assert.equal(await result.text(), 'ok');
    });

    test(name + ' rejects invalid inherited metadata before rendering', () => {
        let started = 0;
        for (const init of [{ status: 204 }, { status: 205 }, { status: 304 },
            { statusText: 'bad\n' }, { headers: { 'bad name': 'x' } }]) {
            assert.throws(() => respond(Object.create(init), () => { started++; return 'unused'; }), TypeError);
        }
        assert.equal(started, 0);
    });
}
