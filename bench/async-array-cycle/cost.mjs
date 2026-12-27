// A whole async grouped report, including native promises that reveal arrays
// and the same subtotal markup reused in separate sibling groups.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
const modules=await Promise.all(process.argv.slice(2,4).map(path=>import(pathToFileURL(path))));
assert.equal(modules.length,2);
const count=500,rounds=6;
async function page({h,renderToString}){
    const shared=[h('tr',null,h('th',null,'Subtotal'),h('td',null,'Ready & safe'))];
    const groups=Array.from({length:12},(_,group)=>Promise.resolve([
        ...Array.from({length:8},(_,row)=>h('tr',null,
            h('td',null,'Item <'+(group*8+row)+'>'),h('td',null,group*8+row))),
        Promise.resolve(shared)
    ]));
    return await renderToString(h('main',null,h('h1',null,'Inventory report'),
        h('table',null,h('tbody',null,groups))));
}
const expected=await page(modules[0]);assert.equal(await page(modules[1]),expected);
const samples=[[],[]];
async function batch(index,n){
    let result;const start=performance.now(),cpu=process.cpuUsage();
    for(let i=0;i<n;i++)result=await page(modules[index]);
    const elapsed=performance.now()-start,used=process.cpuUsage(cpu);
    assert.equal(result,expected);
    return {wall:Math.round(n*1000/elapsed),cpu:Math.round(n*1000000/(used.user+used.system))};
}
await batch(0,150);await batch(1,150);
for(let pair=0;pair<rounds;pair++)for(const index of pair%2?[1,0]:[0,1]){
    global.gc?.();samples[index].push(await batch(index,count));
}
const median=a=>{const sorted=a.toSorted((x,y)=>x-y);return (sorted[2]+sorted[3])/2;};
console.log(JSON.stringify({name:'async-grouped-report',count,rounds,bytes:Buffer.byteLength(expected),
    sha256:createHash('sha256').update(expected).digest('hex'),batches:samples,
    medians:samples.map(s=>({wall:median(s.map(x=>x.wall)),cpu:median(s.map(x=>x.cpu))}))}));
