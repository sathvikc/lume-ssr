import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

export async function load(root){
    const require=createRequire(join(root,'package.json'));
    return import(pathToFileURL(require.resolve('lume-ssr')));
}
const escape=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replaceAll('"','&quot;').replaceAll("'","&#039;");
const encode=text=>Buffer.from(new TextEncoder().encode(text));
const high='\ud83c',low='\udf75';
const alphabet=['A','<','&','\ud800','\udbff','\udc00','\udfff','é'];
function* words(length,prefix=''){
    if(!length){yield prefix;return;}
    for(const value of alphabet)yield* words(length-1,prefix+value);
}
function* partitions(word){
    for(let mask=0;mask<(1<<(word.length-1));mask++){
        let begin=0;const parts=[];
        for(let i=1;i<word.length;i++)if(mask&(1<<(i-1))){parts.push(word.slice(begin,i));begin=i;}
        parts.push(word.slice(begin));yield parts;
    }
}
const cases=[];
for(let n=1;n<=3;n++)for(const word of words(n))for(const parts of partitions(word))
    cases.push({id:'partition-'+cases.length,parts});
const fixed=[
    ['split-tea',[high,low]],['empty-between',[high,'','',low]],
    ['mixed',['café '+high,'',low+' <&>']],['high-before-ascii',[high,'A']],
    ['high-at-end',['prefix',high,'']],['only-high',[high]],['only-low',[low]],
    ['consecutive-leading',[high,'\ud83d','\ude03']],['well-formed',['🍵','日本語','e\u0301','<&>"\'']],
    ['empty-only',['','']],['markup-boundary',[high,'<',low]],['valid-pair-end',['x🍵','y']]
];
for(const [id,parts] of fixed)cases.push({id,parts});

async function nativeBytes(parts){
    const strings=new ReadableStream({start(controller){for(const part of parts)controller.enqueue(escape(part));controller.close();}});
    return Buffer.from(await new Response(strings.pipeThrough(new TextEncoderStream())).arrayBuffer());
}
async function collect(api,values){
    let nexts=0,returns=0;
    const reader=api.renderSequence(()=>({
        next(){const index=nexts++;return Promise.resolve(index===values.length?{done:true}:{done:false,value:values[index]});},
        return(){returns++;return {done:true};}
    })).getReader();
    assert.equal(nexts,0);
    const chunks=[];
    for(;;){
        const result=await reader.read();
        if(result.done)break;
        chunks.push(Buffer.from(result.value));
        assert.equal(nexts,Math.min(chunks.length,values.length+1));
        const observed=nexts;await Promise.resolve();assert.equal(nexts,observed);
    }
    assert.equal(nexts,values.length+1);assert.equal(returns,0);
    return {bytes:Buffer.concat(chunks),sizes:chunks.map(chunk=>chunk.length)};
}
const codes=parts=>parts.map(part=>Array.from({length:part.length},(_,i)=>part.charCodeAt(i).toString(16)));
const sha=b=>createHash('sha256').update(b).digest('hex');
export async function audit(api,{strict=false}={}){
    let mismatches=0,ordinary=0,nativeChecks=0;
    const details=[],hash=createHash('sha256');
    for(const {id,parts} of cases){
        const expected=encode(escape(parts.join('')));
        const result=await collect(api,parts);
        const equal=result.bytes.equals(expected);
        if(!equal){mismatches++;if(details.length<12)details.push({id,codeUnits:codes(parts),expected:expected.toString('hex'),actual:result.bytes.toString('hex')});}
        if(strict)assert(equal,id);
        const independent=parts.map(part=>encode(escape(part)));
        // Ordinary well-formed fragments must retain all their byte boundaries.
        const wellFormed=parts.every(part=>Buffer.from(part,'utf8').toString('utf8')===part);
        if(wellFormed){ordinary++;assert.deepEqual(result.sizes,independent.map(b=>b.length),id+' chunks');assert(equal,id);}
        if(fixed.some(([name])=>name===id)){assert.deepEqual(await nativeBytes(parts),expected);nativeChecks++;}
        hash.update(result.bytes);
    }
    const compose=api=>[api.raw('<main id="sample">'),['before ',Promise.resolve(high)],
        null,Promise.resolve([false,'',low,' <&>']), api.raw('</main>')];
    const nested=await collect(api,compose(api));
    const expected=encode('<main id="sample">before 🍵 &lt;&amp;&gt;</main>');
    if(strict)assert.deepEqual(nested.bytes,expected);
    const within=await collect(api,[[high,Promise.resolve(low)]]);
    assert.deepEqual(within.bytes,encode('🍵'));
    const buffered=encode(await api.renderToString(api.h(api.Fragment,null,...compose(api))));
    assert.deepEqual(buffered,expected);
    const resolved=Buffer.from(await new Response(api.renderToStream(()=>api.h(api.Fragment,null,...compose(api)),{}, {progressive:false})).arrayBuffer());
    assert.deepEqual(resolved,expected);
    return {cases:cases.length,ordinary,nativeChecks,mismatches,examples:details,combinedSHA256:hash.digest('hex'),
        nested:{actual:nested.bytes.toString('hex'),expected:expected.toString('hex'),sizes:nested.sizes},
        withinYield:within.bytes.toString('hex'),bufferedResolvedSHA256:sha(expected)};
}
if(process.argv[1]&&process.argv[1].endsWith('/corpus.mjs')){
    const [root,mode]=process.argv.slice(2);
    console.log(JSON.stringify({node:process.version,...await audit(await load(root),{strict:mode==='strict'})},null,2));
}
