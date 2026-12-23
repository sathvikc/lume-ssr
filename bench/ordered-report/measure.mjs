import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cpus, release } from 'node:os';
import { bufferedReport, orderedReport, Row, shell, tail } from './report.mjs';
import { createCursor } from './fixture.mjs';
import { jarReport } from './peer.mjs';
import { renderToString } from 'lume-ssr';

// A second buffered baseline avoids storing an array of SafeStrings.
async function bufferedConcat(openRows) {
    let body = '';
    for await (const row of openRows(new AbortController().signal)) body += await renderToString(Row, row);
    return shell + body + tail;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const text = chunk => typeof chunk === 'string' ? chunk : decoder.decode(chunk);
const bytes = chunk => typeof chunk === 'string' ? encoder.encode(chunk) : chunk;
const snapshot = stats => ({ ...stats });

async function until(predicate, message = 'Timed out waiting for cursor') {
    const start = performance.now();
    while (!predicate()) {
        if (performance.now() - start > 3000) throw Error(message);
        await sleep(5);
    }
}
async function readAll(stream) {
    const reader = stream.getReader();
    let value = '';
    try {
        while (true) {
            const chunk = await reader.read();
            if (chunk.done) return value;
            value += text(chunk.value);
        }
    } finally { reader.releaseLock(); }
}
async function noDemand() {
    const count = 16;
    const buffered = createCursor({ count });
    const eager = bufferedReport(buffered.openRows);
    const concatenated = createCursor({ count });
    const concat = bufferedConcat(concatenated.openRows);
    const ordered = createCursor({ count });
    const stream = orderedReport(ordered.openRows);
    const peer = createCursor({ count });
    const pushed = jarReport(peer.openRows);
    await until(() => peer.stats.released === 1 && buffered.stats.released === 1 && concatenated.stats.released === 1);
    const result = { count, beforeAnyRead: {
        buffered: snapshot(buffered.stats), bufferedConcat: snapshot(concatenated.stats), ordered: snapshot(ordered.stats), jar: snapshot(peer.stats)
    } };
    assert.equal(ordered.stats.opened, 0);
    assert.equal(ordered.stats.requested, 0);
    assert.equal(buffered.stats.yielded, count);
    assert.equal(concatenated.stats.yielded, count);
    assert.equal(peer.stats.yielded, count);
    const expected = await eager;
    assert.equal(await concat, expected);
    assert.equal(await readAll(stream), expected);
    assert.equal(await readAll(pushed), expected);
    return result;
}
async function slowReader() {
    const cursor = createCursor({ count: 16 });
    const reader = orderedReport(cursor.openRows).getReader();
    assert.equal(text((await reader.read()).value), shell);
    await sleep(25);
    assert.equal(cursor.stats.requested, 0);
    const observations = [snapshot(cursor.stats)];
    for (let i = 1; i <= 4; ++i) {
        assert.match(text((await reader.read()).value), new RegExp('data-row="' + i + '"'));
        await sleep(25);
        assert.equal(cursor.stats.requested, i);
        observations.push(snapshot(cursor.stats));
    }
    await reader.cancel('consumer stopped');
    assert.equal(cursor.stats.released, 1);
    assert.equal(cursor.stats.yielded, 4);
    const eager = createCursor({ count: 16 });
    const pushed = jarReport(eager.openRows).getReader();
    assert.equal(text((await pushed.read()).value), shell);
    await until(() => eager.stats.released === 1);
    const peerAfterOne = snapshot(eager.stats);
    assert.equal(peerAfterOne.yielded, 16);
    await pushed.cancel();
    return { orderedAfterShellAndEachOfFourRows: observations,
        orderedAfterCancel: snapshot(cursor.stats), jarAfterShellOnly: peerAfterOne };
}

async function lifecycle() {
    const pre = createCursor({ count: 10 });
    const preAborted = new AbortController();
    const reason = new Error('pre-aborted');
    preAborted.abort(reason);
    const preReader = orderedReport(pre.openRows, { signal: preAborted.signal }).getReader();
    await assert.rejects(preReader.read(), error => error === reason);
    assert.equal(pre.stats.opened, 0);

    const cancelled = createCursor({ count: 10, delay: 500 });
    const reader = orderedReport(cancelled.openRows).getReader();
    await reader.read();
    const pending = reader.read();
    await until(() => cancelled.stats.requested === 1);
    const start = performance.now();
    await reader.cancel('cancelled while waiting');
    assert.equal((await pending).done, true);
    assert.equal(cancelled.stats.released, 1);
    assert.equal(cancelled.stats.aborted, 1);
    assert.equal(cancelled.stats.yielded, 0);
    const cancelMs = performance.now() - start;

    const aborted = createCursor({ count: 10, delay: 500 });
    const work = new AbortController();
    const external = orderedReport(aborted.openRows, { signal: work.signal }).getReader();
    await external.read();
    const reading = external.read();
    const failure = new Error('external abort');
    const rejected = assert.rejects(reading, error => error === failure);
    await until(() => aborted.stats.requested === 1);
    work.abort(failure);
    await rejected;
    await until(() => aborted.stats.released === 1);
    assert.equal(aborted.stats.aborted, 1);

    let releaseGate;
    let started = false;
    let released = false;
    let gate = new Promise(resolve => { releaseGate = resolve; });
    const peer = jarReport(() => (async function* () {
        try { started = true; await gate; yield { id: 1, name: 'Gated row', available: 1 }; }
        finally { released = true; }
    })()).getReader();
    assert.equal(text((await peer.read()).value), shell);
    await until(() => started);
    await peer.cancel();
    assert.equal(released, false);
    releaseGate();
    await until(() => released);

    // If a producer ignores its signal, native reader cancellation closes
    // the pending read but its cleanup promise can still wait for return().
    started=false;released=false;
    gate=new Promise(resolve=>{releaseGate=resolve;});
    const ignored=orderedReport(()=>(async function*(){
        try {started=true;await gate;yield {id:1,name:'Gated row',available:1};}
        finally {released=true;}
    })()).getReader();
    await ignored.read();
    const ignoredRead=ignored.read();
    await until(()=>started);
    let cleanupDone=false;
    const ignoringCancel=ignored.cancel().then(()=>{cleanupDone=true;});
    assert.equal((await ignoredRead).done,true);
    await sleep(10);
    assert.equal(cleanupDone,false);
    releaseGate();
    await ignoringCancel;
    assert.equal(released,true);

    // Cancellation during synchronous acquisition must not pull a new cursor.
    const acquisition = new AbortController();
    let lateReturns=0, lateNexts=0;
    const acquisitionFailure=new Error('cancelled during acquisition');
    const late=orderedReport(()=>{
        acquisition.abort(acquisitionFailure);
        return {
            [Symbol.asyncIterator]() { return this; },
            async next(){++lateNexts;return {done:true};},
            async return(){++lateReturns;return {done:true};}
        };
    },{signal:acquisition.signal}).getReader();
    await late.read();
    await assert.rejects(late.read(),error=>error===acquisitionFailure);
    await until(()=>lateReturns===1);
    assert.equal(lateNexts,0);

    let returnCalls = 0;
    const cleanupFailure = new Error('cleanup failed');
    const cleanup = orderedReport(() => ({
        [Symbol.asyncIterator]() { return this; },
        async next() { return { value: { id: 1, name:'One', available: 1 }, done:false }; },
        async return() { ++returnCalls; throw cleanupFailure; }
    })).getReader();
    await cleanup.read(); await cleanup.read();
    await assert.rejects(cleanup.cancel(), error => error === cleanupFailure);
    assert.equal(returnCalls, 1);

    const bf = createCursor({ count: 3, failAt: 2 });
    await assert.rejects(bufferedReport(bf.openRows), /Synthetic cursor failure/);
    assert.equal(bf.stats.released, 1);
    const nf = createCursor({ count: 3, failAt: 2 });
    const nr = orderedReport(nf.openRows).getReader();
    assert.equal(text((await nr.read()).value), shell);
    assert.match(text((await nr.read()).value), /data-row="1"/);
    await assert.rejects(nr.read(), /Synthetic cursor failure/);
    assert.equal(nf.stats.released, 1);
    const jf = createCursor({ count: 3, failAt: 2, delay: 30 });
    const jr = jarReport(jf.openRows).getReader();
    assert.equal(text((await jr.read()).value), shell);
    assert.match(text((await jr.read()).value), /data-row="1"/);
    await assert.rejects(jr.read(), /Synthetic cursor failure/);
    assert.equal(jf.stats.released, 1);
    for (const mode of ['buffered','ordered','jar']) {
        const empty = createCursor({ count: 0 });
        const html = mode === 'buffered' ? await bufferedReport(empty.openRows) :
            await readAll(mode === 'ordered' ? orderedReport(empty.openRows) : jarReport(empty.openRows));
        assert.equal(html,shell+tail);
        assert.equal(empty.stats.released,1);
    }
    return { preAborted: snapshot(pre.stats), pendingCancel: snapshot(cancelled.stats),
        pendingCancelMs: cancelMs, externalAbort: snapshot(aborted.stats),
        jarCancelReturnedBeforePendingItem: true, jarFinallyAfterRelease: true,
        uncooperativeNativeCancelAwaitedCleanup: cleanupDone,
        cancelledAcquisition: { returns: lateReturns, nexts: lateNexts },
        cleanupFailureReturnCalls:returnCalls, failureStages:['buffered before output','ordered after row','jar after row'],
        emptyAll:true };
}

async function sample(mode, count, delay = 0) {
    global.gc?.();
    const initialHeap = process.memoryUsage().heapUsed;
    let observedHeap = initialHeap;
    function observe() { observedHeap = Math.max(observedHeap, process.memoryUsage().heapUsed); }
    const cursor = createCursor({ count, delay });
    // Sample while the producer advances and while the sink consumes.
    function tracked(signal) {
        return (async function* () {
            for await (const row of cursor.openRows(signal)) {
                if (row.id % 1024 === 0) observe();
                yield row;
            }
        })();
    }
    const hash = createHash('sha256');
    const start = performance.now();
    let firstChunkMs, firstRowMs, chunks = 0, totalBytes = 0;
    function consume(chunk) {
        const now=performance.now()-start;
        firstChunkMs ??= now;
        if (firstRowMs === undefined && text(chunk).includes('<tr data-row=')) firstRowMs = now;
        ++chunks;
        const byte=bytes(chunk);
        totalBytes+=byte.byteLength;
        hash.update(byte);
        if (chunks % 1024 === 0) observe();
    }
    if (mode === 'buffered' || mode === 'buffered-concat') {
        const html = await (mode === 'buffered' ? bufferedReport(tracked) : bufferedConcat(tracked));
        observe();
        consume(html);
    } else {
        const reader = (mode === 'ordered' ? orderedReport(tracked) : jarReport(tracked)).getReader();
        try {
            while (true) {
                const item = await reader.read();
                if (item.done) break;
                consume(item.value);
            }
        } finally { reader.releaseLock(); }
    }
    const duration=performance.now()-start;
    observe();
    const maxRSSKiB = process.resourceUsage().maxRSS;
    global.gc?.();
    assert.equal(cursor.stats.yielded,count);
    assert.equal(cursor.stats.released,1);
    return { mode,count,delay,firstChunkMs,firstRowMs,duration,chunks,totalBytes,
        sha256:hash.digest('hex'),initialHeap,observedHeap,afterGcHeap:process.memoryUsage().heapUsed,
        maxRSSKiB,stats:snapshot(cursor.stats) };
}
const modes=['buffered','buffered-concat','ordered','jar'];
if(process.argv[2]){
    console.log(JSON.stringify(await sample(process.argv[2],Number(process.argv[3]||50000),Number(process.argv[4]||0))));
}else{
    const delayed=[];
    const large=[];
    for(let round=0;round<3;round++){
        for(let i=0;i<modes.length;i++){
            const mode=modes[(i+round)%modes.length];
            delayed.push(await sample(mode,3,75));
            const child=spawnSync(process.execPath,['--expose-gc',fileURLToPath(import.meta.url),mode,'50000'],{encoding:'utf8'});
            if(child.status!==0)throw Error(child.stderr);
            large.push(JSON.parse(child.stdout));
        }
    }
    for(const samples of [delayed,large]){
        assert.equal(new Set(samples.map(s=>s.sha256)).size,1,'all output bytes must match');
        assert.equal(new Set(samples.map(s=>s.totalBytes)).size,1);
    }
    const require=createRequire(import.meta.url);
    const meta=JSON.parse(await readFile(new URL('../package.json',pathToFileURL(require.resolve('lume-ssr/jsx-runtime'))),'utf8'));
    const pack=await readFile('lume-ssr-'+meta.version+'.tgz');
    const result={node:process.version,v8:process.versions.v8,cpu:cpus()[0].model,kernel:release(),peer:'4.0.1',
        baseline:'ffa0fe52c9d70e080c6d04dddf3643b9fd7d9614',packageVersion:meta.version,
        packSHA256:createHash('sha256').update(pack).digest('hex'),
        noDemand:await noDemand(),slowReader:await slowReader(),lifecycle:await lifecycle(),delayed,large};
    await writeFile('result.json',JSON.stringify(result,null,2)+'\n');
    console.log('Lifecycle, no-demand, slow reader, delayed and finite report byte identity all passed');
}
