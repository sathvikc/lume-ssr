import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
const entry = process.argv[2] ?? 'lume-ssr';
const cases={
    'initial-invalid-final-tag':`use({name:'a',element:()=>({tag:'not a tag',children:['second']})});try{h('span',null,Promise.reject(Error('initial rejected')))}catch(e){console.log('caught',e.message)}`,
    'intermediate-hook-throw':`use({name:'a',element:()=>({children:[Promise.reject(Error('intermediate rejected'))]})});use({name:'b',element:()=>{throw Error('plugin failed')}});try{h('span',null,'initial')}catch(e){console.log('caught',e.message)}`,
    'intermediate-removed-then-throw':`use({name:'a',element:()=>({children:[Promise.reject(Error('first replacement rejected'))]})});use({name:'b',element:()=>({children:['second']} )});use({name:'c',element:()=>{throw Error('plugin failed')}});try{h('span',null,'initial')}catch(e){console.log('caught',e.message)}`,
    'intermediate-result-getter':`use({name:'a',element:()=>({children:[Promise.reject(Error('intermediate rejected'))]})});use({name:'b',element:()=>({get props(){throw Error('plugin result getter failed')}})});try{h('span',null,'initial')}catch(e){console.log('caught',e.message)}`,
    'previous-attribute-getter':`use({name:'a',element:()=>({children:[Promise.reject(Error('previous rejected'))]})});use({name:'b',element:()=>({children:['final'],props:{get title(){throw Error('attribute failed')}}})});try{h('span',null,'initial')}catch(e){console.log('caught',e.message)}`,
    'final-attribute-getter':`use({name:'a',element:()=>({children:[Promise.reject(Error('final rejected'))],props:{get title(){throw Error('attribute failed')}}})});try{h('span',null,'initial')}catch(e){console.log('caught',e.message)}`,
    'original-hook-throw':`use({name:'b',element:()=>{throw Error('plugin failed')}});try{h('span',null,Promise.reject(Error('original rejected')))}catch(e){console.log('caught',e.message)}`,
    'success-retained-promise':`let species=0,calls=0;class Tracked extends Promise{static get [Symbol.species](){species++;return Promise}};const promise=new Tracked(r=>r('<ok>'));use({name:'a',element(_t,_p,c){calls++;return {get children(){calls++;return [c[0]]}}}});console.log(String(await h('span',null,promise)),species,calls)`,
    'failure-all-collections':`let species=0,reads=0,hookOrder=[];
        class Tracked extends Promise{static get [Symbol.species](){species++;return Promise}}
        const rejected=message=>new Tracked((_,reject)=>reject(Error(message)));
        const original=rejected('original'),middle=rejected('middle'),end=rejected('end');
        const lazy={get then(){reads++;throw Error('unused then getter')}};
        const nested=[middle,lazy];Object.defineProperty(nested,'2',{get(){reads++;throw Error('unused array getter')}});
        Object.defineProperty(middle,'then',{get(){reads++;throw Error('native then getter')}});
        const primary=Error('plugin failed');
        use({name:'a',element(_t,_p,c){hookOrder.push('a');return {children:[c[0],nested]}}});
        use({name:'b',element(_t,_p,c){hookOrder.push('b');return {children:[c[0],middle,end]}}});
        use({name:'c',element(){hookOrder.push('c');throw primary}});
        try{h('span',null,[original])}catch(e){console.log('caught exact error',e===primary)}
        await new Promise(r=>setImmediate(r));console.log('species',species,'reads',reads,'hooks',hookOrder.join(','))`,
    'failure-shared-promise':`let species=0;class Tracked extends Promise{static get [Symbol.species](){species++;return Promise}};const x=new Tracked((_,r)=>r(Error('shared rejected')));use({name:'a',element(_t,_p,c){return {children:[c[0],c[0]]}}});use({name:'b',element(_t,_p,c){return {children:[[c[0]],[c[1]]]}}});use({name:'c',element(){throw Error('plugin failed')}});try{h('span',null,x)}catch(e){console.log('caught',e.message)};await new Promise(r=>setImmediate(r));console.log('species',species)`
};
const receipts=[];
for(const[id,body]of Object.entries(cases)){
    const r=spawnSync(process.execPath,['--unhandled-rejections=strict','--input-type=module','-e',`import {h,use} from ${JSON.stringify(entry)};${body};await new Promise(r=>setTimeout(r,15))`],{encoding:'utf8',timeout:5000});
    receipts.push({id,status:r.status,stdout:r.stdout.trim(),error:r.stderr.split('\n').find(l=>l.startsWith('Error:'))||''});
}
assert.equal(receipts.length,10);
const expectedOutput = {
    'initial-invalid-final-tag': 'caught Invalid tag name: "not a tag"',
    'intermediate-hook-throw': 'caught plugin failed',
    'intermediate-removed-then-throw': 'caught plugin failed',
    'intermediate-result-getter': 'caught plugin result getter failed',
    'previous-attribute-getter': 'caught attribute failed',
    'final-attribute-getter': 'caught attribute failed',
    'original-hook-throw': 'caught plugin failed',
    'success-retained-promise': '<span>&lt;ok&gt;</span> 1 3',
    'failure-all-collections': 'caught exact error true\nspecies 3 reads 0 hooks a,b,c',
    'failure-shared-promise': 'caught plugin failed\nspecies 1'
};
for (const receipt of receipts) {
    assert.equal(receipt.stdout, expectedOutput[receipt.id], receipt.id);
    assert.equal(receipt.status, 0, receipt.id + ': ' + receipt.error);
}
console.log(JSON.stringify({node:process.version,receipts},null,2));
