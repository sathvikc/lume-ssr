import assert from 'node:assert/strict';
import { workloads } from './workloads.mjs';
const [first, second] = process.argv.slice(2);
const a = await workloads(first), b = await workloads(second);
const counts = {inventory:500, report:2, buffered:2, paused:1};
const receipt = {node:process.version,counts,workloads:{}};
for (const [mode,count] of Object.entries(counts)) {
    const expected=await a[mode]();
    assert.deepEqual(await b[mode](),expected);
    await a[mode](); await b[mode]();
    const sample = async f => {
        globalThis.gc?.();
        const before=process.memoryUsage().heapUsed;
        const start=performance.now(), cpu=process.cpuUsage();
        for(let i=0;i<count;i++) assert.deepEqual(await f(),expected);
        const wallMs=performance.now()-start, delta=process.cpuUsage(cpu);
        return {wallMs,cpuMs:(delta.user+delta.system)/1000,heapBefore:before,heapAfter:process.memoryUsage().heapUsed,maxRSSKiB:process.resourceUsage().maxRSS};
    };
    const pairs=[];
    for(let i=0;i<6;i++) {
        let x,y;
        if(i%2) {y=await sample(b[mode]);x=await sample(a[mode]);}
        else {x=await sample(a[mode]);y=await sample(b[mode]);}
        pairs.push({a:x,b:y});
    }
    receipt.workloads[mode]={expected,pairs};
}
await a.cancel(); await b.cancel();
receipt.cancel='equal once-release, one pending read';
console.log(JSON.stringify(receipt,null,2));
