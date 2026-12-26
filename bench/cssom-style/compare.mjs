// Paired local style-heavy comparison; not a cross-framework ranking.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

const [beforeRoot,afterRoot]=process.argv.slice(2);
if(!beforeRoot||!afterRoot)throw Error('Pass absolute installed consumer directories');
const load=root=>import(pathToFileURL(createRequire(join(root,'package.json')).resolve('lume-ssr')).href);
const before=await load(beforeRoot),after=await load(afterRoot);
const styles=Array.from({length:24},(_,i)=>({
    width:'160px', marginTop:0, backgroundColor:i%2?'white':'navy',
    '--AccentColor':i%2?'red':'blue', color:'var(--AccentColor)',
    opacity:0.8, WebkitLineClamp:2, webkitBoxOrient:'vertical',
    display:'-webkit-box', overflow:'hidden', float:i%2?'left':'right'
}));
const page=({h,renderToString})=>renderToString(h('main',null,styles.map((style,i)=>
    h('article',{style},h('h2',null,'Card '+i),h('p',null,'Inventory <&>')))));
const expected=page(before);assert.equal(page(after),expected);
function sample(renderer){
    for(let i=0;i<500;i++)page(renderer);
    let length=0;const start=performance.now();
    for(let i=0;i<3000;i++)length+=page(renderer).length;
    const elapsed=performance.now()-start;
    assert.equal(length,expected.length*3000);
    return elapsed;
}
const median=values=>{const sorted=[...values].sort((a,b)=>a-b);return (sorted[4]+sorted[5])/2;};
function pair(right){
    const samples=[];
    for(let i=0;i<10;i++){
        let a,b;
        if(i%2){b=sample(right);a=sample(before);}else{a=sample(before);b=sample(right);}
        samples.push({beforeMs:a,afterMs:b,changePct:(b/a-1)*100});
    }
    return {samples,medianChangePct:median(samples.map(s=>s.changePct))};
}
console.log(JSON.stringify({node:process.version,workload:'24 cards, 11 ordinary styles per card',bytes:Buffer.byteLength(expected),iterations:3000,aa:pair(before),ab:pair(after)},null,2));
