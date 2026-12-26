import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export async function workloads(root) {
    const installed = join(root,'node_modules/lume-ssr');
    const imp = path => import(pathToFileURL(join(installed,path)));
    const api = await imp('src/index.js');
    const { createInventoryHandler } = await imp('examples/inventory/app.mjs');
    const { Row, shell, tail, bufferedReport } = await imp('examples/ordered-report/report.mjs');
    const { createCursor } = await imp('examples/ordered-report/fixture.mjs');
    const handle = createInventoryHandler();
    const queries = ['/', '/?q=Tea', '/?q=%3Cscript%3E%26%22', '/request?item=tea', '/request?item=filter'];
    const inventory = async () => {
        const hash = createHash('sha256');
        let bytes = 0;
        for (const path of queries) {
            const response = await handle(new Request('http://localhost'+path));
            assert.equal(response.status,200);
            const text = await response.text();
            assert.ok(!text.includes('<script>'));
            hash.update(text); bytes += Buffer.byteLength(text);
        }
        return { bytes, digest:hash.digest('hex') };
    };
    const report = async (paused = false) => {
        const cursor = createCursor({count:50000});
        const reader = api.renderSequence(cursor.openRows,{
            before:()=>api.raw(shell),render:Row,after:()=>api.raw(tail)
        }).getReader();
        const hash = createHash('sha256');
        let chunks = 0, bytes = 0;
        assert.equal(cursor.stats.opened,0);
        for (;;) {
            const {done,value} = await reader.read();
            if (done) break;
            chunks++; bytes+=value.length; hash.update(value);
            if(chunks===1) assert.equal(cursor.stats.opened,0);
            if(paused && chunks%10000===0) {
                const requested = cursor.stats.requested;
                await sleep(5);
                assert.equal(cursor.stats.requested,requested);
            }
        }
        assert.equal(chunks,50002); assert.equal(bytes,5037842);
        assert.deepEqual(cursor.stats,{opened:1,requested:50000,yielded:50000,released:1,aborted:0});
        const digest=hash.digest('hex');
        assert.equal(digest,'d7bf048d4a5c347d7d8e8358a0b58b5f5a033efee8111e0b98972c21a851124e');
        return {bytes,digest,chunks};
    };
    const buffered = async () => {
        const cursor=createCursor({count:50000});
        const text=await bufferedReport(cursor.openRows);
        assert.deepEqual(cursor.stats,{opened:1,requested:50000,yielded:50000,released:1,aborted:0});
        return {bytes:Buffer.byteLength(text),digest:createHash('sha256').update(text).digest('hex')};
    };
    const cancel = async () => {
        const cursor=createCursor({count:16,delay:1000});
        const reader=api.renderSequence(cursor.openRows,{before:()=>api.raw(shell),render:Row,after:()=>api.raw(tail)}).getReader();
        await reader.read(); assert.equal(cursor.stats.opened,0);
        const pending=reader.read();
        while(!cursor.stats.requested) await sleep(1);
        await reader.cancel('consumer stopped');
        assert.ok((await pending).done);
        assert.deepEqual(cursor.stats,{opened:1,requested:1,yielded:0,released:1,aborted:1});
    };
    return {inventory,report,buffered,paused:()=>report(true),cancel};
}

if (process.argv[2] === 'profile') {
    const w=await workloads(process.argv[3]);
    const mode=process.argv[4], count=Number(process.argv[5]);
    for(let i=0;i<count;i++) await w[mode]();
}
