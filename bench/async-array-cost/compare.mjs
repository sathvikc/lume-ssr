import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { workloads } from '../render-profile/workloads.mjs';
const [first,second,order] = process.argv.slice(2);
assert.ok(['AA','AB','BA'].includes(order));
async function load(root) {
    const ordinary=await workloads(root);
    const {h,renderToString,renderToStream,Suspense}=await import(pathToFileURL(join(root,'node_modules/lume-ssr/src/index.js')));
    function page(grouped){
        const shared=[h('tr',null,h('th',null,'Subtotal'),h('td',null,'Ready & safe'))];
        const groups=Array.from({length:12},(_,group)=>{
            const rows=[...Array.from({length:8},(_,row)=>h('tr',null,
                h('td',null,'Item <'+(group*8+row)+'>'),h('td',null,group*8+row))),grouped?Promise.resolve(shared):shared];
            return grouped?Promise.resolve(rows):rows;
        });
        return h('main',null,h('h1',null,'Inventory report'),h('table',null,h('tbody',null,groups)));
    }
    const summarize=html=>({bytes:Buffer.byteLength(html),digest:createHash('sha256').update(html).digest('hex')});
    return {...ordinary,
        static:()=>summarize(renderToString(page(false))),
        grouped:async()=>summarize(await renderToString(page(true))),
        progressive:async()=>summarize(await new Response(renderToStream(()=>h('main',null,
            h(Suspense,{fallback:h('p',null,'Waiting')},page(true))))).text())
    };
}
const a=await load(first),b=await load(second);
const counts={inventory:200,static:1000,grouped:500,report:2,buffered:2,progressive:500};
let seed=0xabc2019;
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/0x100000000;}
function shuffle(items){
    for(let i=items.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[items[i],items[j]]=[items[j],items[i]];}
    return items;
}
const receipt={node:process.version,order,counts,seed,workloads:{}};
for(const mode of shuffle(Object.keys(counts))){
    const count=counts[mode],expected=await a[mode]();
    assert.deepEqual(await b[mode](),expected);
    const sync=mode==='static';
    const sample=async f=>{
        globalThis.gc?.();
        const before=process.memoryUsage();
        const cpu=process.cpuUsage(),start=performance.now();
        let actual;
        if(sync) for(let i=0;i<count;i++)actual=f();
        else for(let i=0;i<count;i++)actual=await f();
        const wallMs=performance.now()-start,delta=process.cpuUsage(cpu),after=process.memoryUsage();
        assert.deepEqual(actual,expected);
        return {wallMs,cpuMs:(delta.user+delta.system)/1000,heapBefore:before.heapUsed,
            heapAfter:after.heapUsed,rssBefore:before.rss,rssAfter:after.rss,maxRSSKiB:process.resourceUsage().maxRSS};
    };
    // Warm both before recording; process and first-position order are reversed separately.
    await sample(a[mode]);await sample(b[mode]);
    const pairs=[];
    for(const first of shuffle(['a','a','a','b','b','b'])){
        let x,y;
        if(first==='a'){x=await sample(a[mode]);y=await sample(b[mode]);}
        else{y=await sample(b[mode]);x=await sample(a[mode]);}
        pairs.push({first,a:x,b:y});
    }
    receipt.workloads[mode]={expected,pairs};
}
await a.cancel();await b.cancel();
receipt.cancel='equal once-release, one pending read';
console.log(JSON.stringify(receipt,null,2));
