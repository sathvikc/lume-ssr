import assert from 'node:assert/strict';
import { once } from 'node:events';
import { get } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { createGunzip } from 'node:zlib';
import { createHttpApp, startHttpServer } from './build/http.js';

const gates = new Map(), renders = [], errors = [], aborts = [];
const key = (label, side) => label + ':' + side;
const app = createHttpApp({
    onRender: label => renders.push(label),
    onError: error => errors.push(error.message),
    prepare: label => label === 'bad-shell' ? Promise.reject(Error('Shell failed')) : label,
    load(label, side, signal) {
        if (!label.startsWith('hold-')) return Promise.resolve(label + ' ' + side);
        return new Promise((resolve, reject) => {
            const abort = () => {
                aborts.push(key(label, side));
                reject(signal.reason);
            };
            signal.addEventListener('abort', abort, { once: true });
            gates.set(key(label, side), {
                resolve: () => { signal.removeEventListener('abort', abort); resolve(label + ' ' + side); },
                reject: () => { signal.removeEventListener('abort', abort); reject(Error('Section failed')); }
            });
            if (signal.aborted) abort();
        });
    }
});
const server = startHttpServer(app);
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const pathFor = (path, label) => path + '?label=' + encodeURIComponent(label);
const direct = (path, init = {}) => app.fetch(new Request('http://local.test' + path, init));
const http = (path, init = {}) => fetch(origin + path, { signal: AbortSignal.timeout(6000), ...init });
const modes = [['direct',direct],['http',http]];
const cookies = ['view=report; Path=/; SameSite=Lax', 'preview=demo; Path=/; HttpOnly'];
function headers(response, status = 202) {
    assert.equal(response.status, status);
    assert.equal(response.headers.get('x-before'), 'request');
    assert.equal(response.headers.get('x-after'), 'response');
    assert.deepEqual(response.headers.getSetCookie(), cookies);
}
function nonce(response) {
    const match = /script-src 'nonce-([0-9a-f]+)'/.exec(response.headers.get('content-security-policy'));
    assert(match); return match[1];
}
function checkNonce(text, value) {
    const scripts = [...text.matchAll(/<script nonce="([^"]+)">/g)].map(match => match[1]);
    assert.deepEqual(scripts, Array(3).fill(value));
}
function timed(promise, ms = 5000) {
    let timer;
    return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Timed out')), ms); })])
        .finally(() => clearTimeout(timer));
}
async function until(fn) {
    const end = Date.now() + 5000;
    while (!fn()) { if (Date.now() >= end) throw Error('Condition timed out'); await delay(10); }
}
function reader(response) {
    const input = response.body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    return {
        async until(needle) {
            while (!text.includes(needle)) {
                const { value, done } = await timed(input.read());
                if (done) throw Error('Body ended before ' + needle);
                text += decoder.decode(value, { stream:true });
            }
            return text;
        },
        async all() {
            for (;;) {
                const { value, done } = await timed(input.read());
                if (done) return text + decoder.decode();
                text += decoder.decode(value, { stream:true });
            }
        }
    };
}
async function release(label, side, fail = false) {
    await until(() => gates.has(key(label, side)));
    const gate = gates.get(key(label, side));
    gates.delete(key(label, side));
    gate[fail ? 'reject' : 'resolve']();
}
const evidence = { node:process.version, hono:'5.0.5', adapter:'2.2.0', overrideGlobalObjects:false, controls:[] };
try {
    for (const [mode, request] of modes) {
        const label = '<input> &copy;';
        const directStatus = await request('/context-status');
        assert.equal(directStatus.status, 200);
        assert.equal(directStatus.headers.get('x-before'), null);
        assert.equal(directStatus.headers.get('x-after'), 'response');
        assert.deepEqual(directStatus.headers.getSetCookie(), cookies.slice(1));
        await directStatus.text();
        const buffered = await request(pathFor('/buffered', label)); headers(buffered);
        const resolved = await request(pathFor('/resolved', label)); headers(resolved);
        const body = await buffered.text();
        assert.equal(await resolved.text(), body);
        assert.match(body,/&lt;input&gt; &amp;copy;/);
        assert.doesNotMatch(body,/<input|<script|data-lume-boundary/);
        const widget = await request(pathFor('/hono-jsx',label)); headers(widget,200);
        assert.match(await widget.text(),/&lt;input&gt; &amp;copy;/);
        const before = renders.length;
        const head = await request(pathFor('/progressive','hold-head-'+mode),{method:'HEAD'});
        headers(head); assert.equal(head.body,null); nonce(head);
        assert.equal(renders.length,before);
        assert.equal(gates.has('hold-head-'+mode+':first'),false);
        const empty = await request('/empty'); headers(empty,204); assert.equal(empty.body,null);
        const missing = await request('/missing'); headers(missing,404); await missing.text();

        const progressLabel = 'hold-' + mode;
        const response = await request(pathFor('/progressive', progressLabel));
        headers(response);
        const n = nonce(response), stream = reader(response);
        const shell = await stream.until('</script>');
        assert.match(shell,/Waiting first/); assert.match(shell,/Waiting second/);
        assert.doesNotMatch(shell,new RegExp(progressLabel + ' (first|second)'));
        await release(progressLabel,'second');
        const second = await stream.until(progressLabel + ' second');
        assert.doesNotMatch(second,new RegExp(progressLabel + ' first'));
        await release(progressLabel,'first');
        const final = await stream.all();
        assert.match(final,new RegExp(progressLabel + ' first')); checkNonce(final,n);

        const recoveryLabel = 'hold-recover-' + mode;
        const recovery = await request(pathFor('/progressive',recoveryLabel));
        const recovering = reader(recovery); await recovering.until('</script>');
        await release(recoveryLabel,'first',true);
        await recovering.until('This section is unavailable.');
        await release(recoveryLabel,'second');
        const recovered = await recovering.all(); checkNonce(recovered,nonce(recovery));
        assert.match(recovered,new RegExp(recoveryLabel + ' second'));
        assert.notEqual(n,nonce(recovery));

        const errorsBefore = errors.length;
        const failed = await request(pathFor('/buffered','bad-shell')); headers(failed,500);
        assert.equal(await failed.text(),'Render failed before returning a response.');
        assert.equal(errors.length,errorsBefore+1);
        let preShell, preBody;
        try {
            const early = await request(pathFor('/progressive','bad-shell'));
            preShell = early.status;
            try { preBody = await early.text(); } catch { preBody = 'body rejected'; }
        } catch { preShell = 'transport rejected'; preBody = 'no response'; }
        assert.equal(errors.length,errorsBefore+1);
        if (mode === 'direct') { assert.equal(preShell,202); assert.equal(preBody,'body rejected'); }
        else { assert.equal(preShell,500); assert.equal(preBody,'Internal Server Error'); }

        const fatalLabel = 'hold-fatal-' + mode;
        const fatal = await request(pathFor('/fatal',fatalLabel)); headers(fatal);
        const fatalStream = reader(fatal); await fatalStream.until('</script>');
        await release(fatalLabel,'first',true);
        await assert.rejects(fatalStream.all());
        // Direct Fetch's caller still owns application cancellation; clean up.
        if (mode === 'direct') await release(fatalLabel,'second');
        else await until(() => aborts.includes(key(fatalLabel,'second')));
        assert.equal(errors.length,errorsBefore+1);

        const abortLabel = 'hold-abort-' + mode;
        const controller = new AbortController();
        const aborted = await request(pathFor('/progressive',abortLabel),{signal:controller.signal});
        const abortStream = reader(aborted); await abortStream.until('</script>');
        controller.abort();
        await assert.rejects(abortStream.all());
        await until(() => aborts.includes(key(abortLabel,'first')) && aborts.includes(key(abortLabel,'second')));
        const healthy = await request('/buffered'); headers(healthy); await healthy.text();
        evidence.controls.push({ mode, rawResponse:{status:200,before:null,cookies:1}, correctedStatus:202,
            cookies, headRenderCount:0, resolvedExactBuffered:true, secondBeforeFirst:true, recovered:true,
            bufferedFailure:500, preShell, preBody, fatalBodyRejected:true, onErrorCalls:1,
            abortBothLoads:true, healthyAfterAbort:true });
    }

    // Actual built-in Hono gzip middleware: observe raw bytes and decoded
    // HTML while both application data promises remain held. No universal
    // latency assertion; this is one local measurement.
    const label = 'hold-compression';
    const output = await timed(new Promise((resolve,reject) => {
        const req = get(origin + pathFor('/compressed',label),{headers:{'accept-encoding':'gzip'}},resolve);
        req.on('error',reject);
    }));
    assert.equal(output.statusCode,202);
    assert.equal(output.headers['content-encoding'],'gzip');
    assert(output.headers.vary.split(',').some(part => part.trim().toLowerCase()==='accept-encoding'));
    assert.deepEqual(output.headers['set-cookie'],cookies);
    let wireBytes = 0, decoded = '';
    output.on('data',chunk => wireBytes += chunk.length);
    const decoder = createGunzip();
    const ended = once(decoder,'end');
    decoder.setEncoding('utf8');
    decoder.on('data',chunk => decoded += chunk);
    output.pipe(decoder);
    await until(() => wireBytes > 0);
    await delay(200);
    const beforeRelease = { wireBytes, decodedBytes:Buffer.byteLength(decoded), shellVisible:decoded.includes('Waiting first') };
    await release(label,'second');
    await release(label,'first');
    await timed(ended);
    assert.match(decoded,/Waiting first/);
    assert.match(decoded,/hold-compression second/);
    assert.match(decoded,/hold-compression first/);
    const normalized = text => text.replace(/nonce="[0-9a-f]+"/g,'nonce="fixture"');
    const identity = await http(pathFor('/progressive',label),{headers:{'accept-encoding':'gzip'}});
    assert.equal(identity.headers.get('content-encoding'),null);
    const identityStream = reader(identity);
    await identityStream.until('</script>');
    await release(label,'second');
    await identityStream.until(label+' second');
    await release(label,'first');
    const identityBody = await identityStream.all();
    assert.equal(normalized(decoded),normalized(identityBody));
    evidence.compression = { beforeRelease, bodyBytes:wireBytes, decodedBytes:Buffer.byteLength(decoded),
        identityShellBeforeRelease:true, sameDecodedMarkupExceptNonce:true, vary:output.headers.vary };
    console.log(JSON.stringify(evidence,null,2));
} finally {
    for (const gate of gates.values()) gate.resolve();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
}
