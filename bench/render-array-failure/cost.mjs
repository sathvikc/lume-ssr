import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { workloads } from '../render-profile/workloads.mjs';

const [first,second,order] = process.argv.slice(2);
assert.ok(['AA','AB','BA'].includes(order));
const rows = Object.freeze(Array.from({length:240},(_,i)=>Object.freeze({
    id:i+1, name:'Inventory <'+i+'>', note:'Ready & safe', quantity:i%12
})));
const summary=html=>({bytes:Buffer.byteLength(html),digest:createHash('sha256').update(html).digest('hex')});
async function load(root) {
    const actual = await workloads(root);
    const {h,renderArray,renderDocument,renderToString,raw}=await import(pathToFileURL(join(root,'node_modules/lume-ssr/src/index.js')));
    const row=item=>h('tr',null,h('th',{scope:'row'},item.id),h('td',null,item.name),h('td',null,item.note),h('td',null,item.quantity));
    const page=markup=>renderDocument({head:h('title',null,'Inventory'),body:h('main',null,h('h1',null,'Inventory report'),h('table',null,h('tbody',null,raw(markup))))});
    const direct=()=>summary(page(renderArray(rows,row)));
    const rootArray=()=>summary(page(renderToString(rows.map(row))));
    const mixed=async()=>summary(await page(await renderArray(rows,item=>item.id%12===0?Promise.resolve(row(item)):row(item))));
    assert.deepEqual(direct(),rootArray());
    assert.deepEqual(await mixed(),direct());
    return {inventory:actual.inventory,direct,rootArray,mixed};
}
const a=await load(first),b=await load(second);
const counts={inventory:200,direct:200,rootArray:200,mixed:200};
let seed=0x59f103;
function shuffle(items) {
    for(let i=items.length-1;i>0;i--){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const j=Math.floor(seed/0x100000000*(i+1));
        [items[i],items[j]]=[items[j],items[i]];
    }
    return items;
}
const receipt={node:process.version,order,counts,seed,workloads:{}};
for(const mode of shuffle(Object.keys(counts))) {
    const count=counts[mode],expected=await a[mode]();
    assert.deepEqual(await b[mode](),expected);
    const sync=mode==='direct'||mode==='rootArray';
    const sample=async f=>{
        globalThis.gc?.();
        const cpu=process.cpuUsage(),start=performance.now();
        let actual;
        if(sync) for(let i=0;i<count;i++)actual=f();
        else for(let i=0;i<count;i++)actual=await f();
        const wallMs=performance.now()-start,delta=process.cpuUsage(cpu);
        assert.deepEqual(actual,expected);
        return {wallMs,cpuMs:(delta.user+delta.system)/1000};
    };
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
console.log(JSON.stringify(receipt,null,2));
