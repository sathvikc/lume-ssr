import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const [consumer] = process.argv.slice(2);
const entry=pathToFileURL(resolve(consumer,'node_modules/lume-ssr/src/index.js')).href;
const cases={
    'initial-invalid-final-tag':`use({name:'a',element:()=>({tag:'not a tag',children:['second']})});try{h('span',null,Promise.reject(Error('initial rejected')))}catch(e){console.log('caught',e.message)}`,
    'intermediate-hook-throw':`use({name:'a',element:()=>({children:[Promise.reject(Error('intermediate rejected'))]})});use({name:'b',element:()=>{throw Error('plugin failed')}});try{h('span',null,'initial')}catch(e){console.log('caught',e.message)}`,
    'intermediate-removed-then-throw':`use({name:'a',element:()=>({children:[Promise.reject(Error('first replacement rejected'))]})});use({name:'b',element:()=>({children:['second']} )});use({name:'c',element:()=>{throw Error('plugin failed')}});try{h('span',null,'initial')}catch(e){console.log('caught',e.message)}`,
    'intermediate-result-getter':`use({name:'a',element:()=>({children:[Promise.reject(Error('intermediate rejected'))]})});use({name:'b',element:()=>({get props(){throw Error('plugin result getter failed')}})});try{h('span',null,'initial')}catch(e){console.log('caught',e.message)}`,
    'previous-attribute-getter':`use({name:'a',element:()=>({children:[Promise.reject(Error('previous rejected'))]})});use({name:'b',element:()=>({children:['final'],props:{get title(){throw Error('attribute failed')}}})});try{h('span',null,'initial')}catch(e){console.log('caught',e.message)}`,
    'final-attribute-getter':`use({name:'a',element:()=>({children:[Promise.reject(Error('final rejected'))],props:{get title(){throw Error('attribute failed')}}})});try{h('span',null,'initial')}catch(e){console.log('caught',e.message)}`,
    'original-hook-throw':`use({name:'b',element:()=>{throw Error('plugin failed')}});try{h('span',null,Promise.reject(Error('original rejected')))}catch(e){console.log('caught',e.message)}`,
    'success-retained-promise':`let species=0,calls=0;class Tracked extends Promise{static get [Symbol.species](){species++;return Promise}};const promise=new Tracked(r=>r('<ok>'));use({name:'a',element(_t,_p,c){calls++;return {get children(){calls++;return [c[0]]}}}});console.log(String(await h('span',null,promise)),species,calls)`,
    'success-discarded-promise':`use({name:'redact',element:()=>({children:['redacted']})});console.log(String(h('span',null,Promise.reject(Error('discarded on success')))))`,
    'mutates-in-place':`use({name:'a',element(_t,_p,c){c[0]='changed';throw Error('plugin failed')}});try{h('span',null,Promise.reject(Error('deleted in place')))}catch(e){console.log('caught',e.message)}`,
    'failure-shared-promise':`let species=0;class Tracked extends Promise{static get [Symbol.species](){species++;return Promise}};const x=new Tracked((_,r)=>r(Error('shared rejected')));use({name:'a',element(_t,_p,c){return {children:[c[0],c[0]]}}});use({name:'b',element(_t,_p,c){return {children:[[c[0]],[c[1]]]}}});use({name:'c',element(){throw Error('plugin failed')}});try{h('span',null,x)}catch(e){console.log('caught',e.message)};await new Promise(r=>setImmediate(r));console.log('species',species)`
};
const receipts=[];
for(const[id,body]of Object.entries(cases)){
    const r=spawnSync(process.execPath,['--unhandled-rejections=strict','--input-type=module','-e',`import {h,use} from ${JSON.stringify(entry)};${body};await new Promise(r=>setTimeout(r,15))`],{encoding:'utf8',timeout:5000});
    receipts.push({id,status:r.status,stdout:r.stdout.trim(),error:r.stderr.split('\n').find(l=>l.startsWith('Error:'))||''});
}
assert.equal(receipts.length,11);
console.log(JSON.stringify({node:process.version,receipts},null,2));
