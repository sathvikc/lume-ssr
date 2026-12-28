import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const [consumer]=process.argv.slice(2);
const entry=pathToFileURL(resolve(consumer,'node_modules/lume-ssr/src/index.js')).href;
const prefix=`import {renderSequence,renderArray} from ${JSON.stringify(entry)};
const reason=Error('input rejected');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function* source(){yield Promise.reject(reason)}
const read=async p=>{try{console.log(await p)}catch(e){console.log('caught',e===reason?'input rejected':e.message)}};
const sequence=mapper=>read(new Response(renderSequence(source,mapper?{render:mapper}:{})).text());
const array=async mapper=>{try{await read(renderArray([Promise.reject(reason)],mapper))}catch(e){console.log('caught',e.message)}};`;
const cases={
    'native-array-ignored':["console.log([Promise.reject(reason)].map(()=> 'ok'))",1],
    'native-iterator-ignored':["console.log(source().map(()=> 'ok').next())",1],
    'native-for-await':["try{for await(const value of source())console.log(value)}catch(e){console.log('caught',e.message)}",0],
    'sequence-ignored':["await sequence(()=> 'ok')",1],
    'sequence-delayed':["await sequence(async p=>{await wait(25);return p})",1],
    'sequence-observed-delayed':["await sequence(async p=>{p.catch(()=>{});await wait(25);return p})",0],
    'sequence-return-same':["await sequence(p=>p)",0],
    'sequence-await':["await sequence(async p=>await p)",0],
    'sequence-no-mapper':["await sequence()",0],
    'sequence-sync-throw':["await sequence(()=>{throw Error('mapper')})",0],
    'sequence-async-reject-ignored-input':["await sequence(async()=>{throw Error('mapper')})",1],
    'sequence-lazy-unused':["let reads=0;function* lazy(){yield {get then(){reads++;throw Error('lazy')}}};console.log(await new Response(renderSequence(lazy,{render:()=> 'ok'})).text());console.log('reads',reads)",0],
    'array-ignored':["await array(()=> 'ok')",1],
    'array-delayed':["await array(async p=>{await wait(25);return p})",1],
    'array-observed-delayed':["await array(async p=>{p.catch(()=>{});await wait(25);return p})",0],
    'array-return-same':["await array(p=>p)",0],
    'array-sync-throw':["await array(()=>{throw Error('mapper')})",0],
    'array-async-reject-ignored-input':["await array(async()=>{throw Error('mapper')})",1],
};
const receipts=[];
for(const [id,[code,expected]] of Object.entries(cases)){
    const result=spawnSync(process.execPath,['--unhandled-rejections=strict','--input-type=module','-e',prefix+code+';await wait(40);'],{encoding:'utf8',timeout:5000});
    const error=result.stderr.split('\n').find(line=>line.startsWith('Error:'))??'';
    assert.equal(result.status,expected,id);
    receipts.push({id,status:result.status,stdout:result.stdout.trim(),error});
}
console.log(JSON.stringify({node:process.version,receipts},null,2));
