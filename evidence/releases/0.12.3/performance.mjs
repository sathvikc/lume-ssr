import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import { cpus } from 'node:os';
import assert from 'node:assert/strict';
const [mode, first, second, variant] = process.argv.slice(2);
async function worker(entry, plugins) {
    const { h,use,renderToString }=await import(pathToFileURL(resolve(entry,'node_modules/lume-ssr/src/index.js')));
    const records=Array.from({length:100},(_,id)=>({id,label:'Item <'+id+'> & stock'}));
    if(plugins==='replace'){
        use({name:'replace',element(tag,_props,children){if(tag==='td')return {children:[...children]}}});
    }else if(plugins==='inspect'){
        use({name:'inspect',element(tag,_props,_children){if(typeof tag!=='string')throw Error('Unexpected tag')}});
    }
    const page=()=>renderToString(h('main',null,
        h('h1',null,'Stock report'),
        h('table',null,h('tbody',null,records.map(row=>h('tr',null,h('td',null,row.id),h('td',null,row.label))))),
        h('p',null,'Report complete')
    ));
    const rendered=page(), bytes=Buffer.byteLength(rendered), sha256=createHash('sha256').update(rendered).digest('hex');
    const payload={bytes,sha256,gzip:gzipSync(rendered).length,brotli:brotliCompressSync(rendered).length};
    for(let i=0;i<750;i++)page();
    const iterations=4000, start=performance.now(), cpuStart=process.cpuUsage();
    for(let i=0;i<iterations;i++)page();
    const ms=performance.now()-start, cpu=process.cpuUsage(cpuStart);
    console.log(JSON.stringify({ms,cpuMs:(cpu.user+cpu.system)/1000,pages:iterations,payload}));
}
if(mode==='worker')await worker(first,second);
else {
    assert.equal(mode,'compare');
    const pairs=[];
    const run=entry=>{
        const r=spawnSync(process.execPath,[process.argv[1],'worker',resolve(entry),variant],{encoding:'utf8',timeout:30000});
        assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);
    };
    for(let i=0;i<7;i++){
        const order=i%2===0?['first','second']:['second','first'], pair={order};
        for(const side of order) pair[side]=run(side==='first'?first:second);
        assert.deepEqual(pair.first.payload,pair.second.payload);
        assert.equal(pair.first.pages,pair.second.pages);
        pair.wallChange=(pair.second.ms/pair.first.ms-1)*100;
        pair.cpuChange=(pair.second.cpuMs/pair.first.cpuMs-1)*100;
        pairs.push(pair);
    }
    const middle=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
    console.log(JSON.stringify({host:cpus()[0]?.model,node:process.version,variant,pairs,medianWallChange:middle(pairs.map(p=>p.wallChange)),medianCpuChange:middle(pairs.map(p=>p.cpuChange)),medianMs:{first:middle(pairs.map(p=>p.first.ms)),second:middle(pairs.map(p=>p.second.ms))}},null,2));
}
