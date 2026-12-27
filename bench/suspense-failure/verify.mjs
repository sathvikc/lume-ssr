import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
const [node = process.execPath, expect = 'candidate'] = process.argv.slice(2);
const version = JSON.parse(await readFile(new URL('node_modules/lume-ssr/package.json', import.meta.url), 'utf8')).version;
const receipt = { version, host: null, mode: expect, cases: {} };
for (const mode of ['string','resolved','progressive','ordered','late']) {
    const worker = fork(new URL('worker.mjs', import.meta.url), [mode], {
        execPath: node, execArgv: ['--unhandled-rejections=strict'], silent: true
    });
    const timeout = setTimeout(() => worker.kill(), 20000);
    timeout.unref();
    let stderr = '';
    worker.stderr.on('data', chunk => stderr += chunk);
    const messages = new Map(), waiters = new Map();
    const exit = new Promise(resolve => worker.once('exit', (code, signal) => resolve({ code, signal })));
    worker.on('message', message => {
        messages.set(message.type, message);
        waiters.get(message.type)?.(message);
    });
    const get = type => messages.has(type) ? Promise.resolve(messages.get(type)) :
        Promise.race([new Promise(resolve => waiters.set(type, resolve)),
            exit.then(result => { throw Error('worker exited before ' + type + ': ' + JSON.stringify(result)); })]);
    try {
        const { origin } = await get('ready');
        const valid = await fetch(origin + '/valid');
        assert.equal(valid.status, 200);
        const bytes = Buffer.from(await valid.arrayBuffer());
        const validBody = { bytes: bytes.length, digest: createHash('sha256').update(bytes).digest('hex') };
        const healthy = await fetch(origin + '/healthy');
        assert.equal(healthy.status, 200);
        const reader = healthy.body.getReader();
        const first = await reader.read();
        assert.equal(new TextDecoder().decode(first.value), '<main>Independent request: ');
        const broken = await fetch(origin + '/broken');
        const primaryStatus = mode === 'late' ? 200 : 500;
        assert.equal(broken.status, primaryStatus);
        if (mode === 'late') {
            const brokenReader = broken.body.getReader();
            let shell = '';
            while (!shell.includes('</script>')) {
                const item = await brokenReader.read();
                assert.equal(item.done, false);
                shell += new TextDecoder().decode(item.value);
            }
            assert.match(shell, /Outer waiting/);
            assert.match(shell, /nonce="fixture"/);
            worker.send('fail');
            await assert.rejects(brokenReader.read());
        } else assert.equal(await broken.text(),'Rendering failed');
        assert.equal((await get('primary')).sameError,true);
        const rest = (async () => {
            let body = '';
            for (;;) {
                const item = await reader.read();
                if (item.done) return { complete: true, body };
                body += new TextDecoder().decode(item.value);
            }
        })().catch(() => ({ complete: false }));
        worker.send('reject');
        const independent = await rest;
        if (expect === 'baseline') {
            const stopped = await exit;
            assert.deepEqual(stopped, { code: 1, signal: null });
            assert.match(stderr, /secondary discarded fallback failure/);
            assert.equal(independent.complete, false);
            receipt.cases[mode] = { validBody, primaryStatus,primaryComplete:mode!=='late', independentComplete:false, workerExit:1, secondaryUnhandled:true };
        } else {
            assert.deepEqual(independent, { complete:true, body:'complete</main>' });
            const survived = await get('survived');
            assert.equal(survived.returns, mode === 'ordered' ? 1 : 0);
            assert.equal(survived.fallbackStarts, 0);
            assert.equal(survived.fallbackGetterReads, 0);
            worker.send('close');
            assert.deepEqual(await exit, { code: 0, signal: null });
            assert.equal(stderr,'');
            receipt.cases[mode] = { validBody, primaryStatus,primaryComplete:mode!=='late', independentComplete:true, workerExit:0,
                secondaryUnhandled:false, returns:survived.returns, fallbackStarts:0, fallbackGetterReads:0 };
        }
    } finally {
        clearTimeout(timeout);
        if (worker.exitCode === null && worker.signalCode === null) worker.kill();
    }
}
import { spawnSync } from 'node:child_process';
receipt.host = spawnSync(node,['-v'],{encoding:'utf8'}).stdout.trim();
console.log(JSON.stringify(receipt,null,2));
