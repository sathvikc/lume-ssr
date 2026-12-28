import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import assert from 'node:assert/strict';
const [mode, first, second] = process.argv.slice(2);
async function trial(entry, count, compression=false) {
    const { renderSequence, h, raw } = await import(pathToFileURL(resolve(entry, 'node_modules/lume-ssr/src/index.js')));
    let opens=0, nexts=0, rows=0, returns=0;
    const hash=createHash('sha256'), parts=[];
    const start=performance.now();
    const stream=renderSequence(() => {
        opens++;
        return {
            next() {
                const id=nexts++;
                return id===count ? {done:true} : {done:false,value:{id,label:'Item <'+id+'> & stock'}};
            },
            return() { returns++;return {done:true}; }
        };
    }, {
        before:()=>raw('<!doctype html><html lang="en"><title>Inventory</title><table><tbody>'),
        render(row) { rows++; return h('tr',null,h('td',null,row.id),h('td',null,row.label)); },
        after:()=>raw('</tbody></table><p>Complete</p></html>')
    }).getReader();
    let bytes=0,chunks=0;
    for (;;) {
        const {done,value}=await stream.read();
        if(done)break;
        bytes+=value.byteLength;chunks++;hash.update(value);
        if(compression)parts.push(Buffer.from(value));
    }
    const result={ms:performance.now()-start,bytes,chunks,sha256:hash.digest('hex'),opens,nexts,rows,returns};
    assert.equal(opens,1);assert.equal(nexts,count+1);assert.equal(rows,count);assert.equal(returns,0);
    assert.equal(chunks,count+2);
    if(compression) {
        const buf=Buffer.concat(parts);
        result.gzip=gzipSync(buf).length;
        result.brotli=brotliCompressSync(buf).length;
    }
    return result;
}
if(mode==='worker'){
    await trial(first,5000);await trial(first,5000);
    console.log(JSON.stringify(await trial(first,50000)));
} else if(mode==='payload') {
    const output=await trial(first,50000,true);console.log(JSON.stringify(output));
} else {
    assert.equal(mode,'compare');
    const pairs=[];
    const run=(entry,mode='worker')=>{
        const r=spawnSync(process.execPath,[process.argv[1],mode,resolve(entry)],{encoding:'utf8',timeout:30000});
        assert.equal(r.status,0,r.stderr);
        return JSON.parse(r.stdout);
    };
    const payloads=[run(first,'payload'),run(second,'payload')];
    const {ms:a,...restA}=payloads[0],{ms:b,...restB}=payloads[1];
    assert.deepEqual(restA,restB);
    for(let i=0;i<7;i++){
        const order=i%2===0?['baseline','candidate']:['candidate','baseline'];
        const pair={order};
        for(const side of order) pair[side]=run(side==='baseline'?first:second);
        const {ms:x,...left}=pair.baseline,{ms:y,...right}=pair.candidate;
        assert.deepEqual(left,right);assert.equal(left.sha256,restA.sha256);
        pair.percentChange=(y/x-1)*100;
        pairs.push(pair);
    }
    const middle=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
    console.log(JSON.stringify({node:process.version,workload:'50000-row ordinary mapped synchronous iterator; incremental SHA-256 sink; no waits or network',payload:restA,pairs,medianMs:{baseline:middle(pairs.map(p=>p.baseline.ms)),candidate:middle(pairs.map(p=>p.candidate.ms))},medianPairedChange:middle(pairs.map(p=>p.percentChange))},null,2));
}
