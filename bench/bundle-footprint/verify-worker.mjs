import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
const cases=['escape-root','sync-root','auto','ordered','resolved','progressive','a11y','mixed'];
const expected={};
for(const name of cases)expected[name]=JSON.parse(execFileSync(process.execPath,['--unhandled-rejections=strict','verify-one.mjs','fixtures/'+(name==='auto'?'auto-source':name)+'.mjs',name],{encoding:'utf8'}));
const tested=[];
const build=JSON.parse(readFileSync('bundle-results.json'));
const isWorker=row=>(row.tool==='esbuild'&&row.condition==='browser')||row.condition==='worker';
const picked=response=>Object.fromEntries(['content-type','content-security-policy','x-warning-count'].map(key=>[key,response.headers.get(key)]));
async function withWorker(script,fn){
    let outbound=0;
    const options=convertV4MiniflareOptions({modules:true,script,compatibilityDate:'2026-12-17',
        compatibilityFlags:['no_nodejs_compat','no_nodejs_compat_v2'],host:'127.0.0.1',port:0,cf:false,
        outboundService(){outbound++;throw new Error('Outbound fetch prohibited');}});
    const mf=new Miniflare({...options,enableDevRegistry:false,telemetry:{enabled:false}});
    try{await fn(await mf.ready);assert.equal(outbound,0);}finally{await mf.dispose();}
}
let environment;
await withWorker("export default {fetch(req){return Response.json({process:typeof process,Buffer:typeof Buffer,signal:!!req.signal})}}",async server=>{
    environment=await (await fetch(server)).json();
    assert.deepEqual(environment,{process:'undefined',Buffer:'undefined',signal:true});
});
for(const row of build.results.filter(row=>cases.includes(row.name)&&isWorker(row))){
    const script=readFileSync('out/'+row.file,'utf8');
    const actual=[];
    await withWorker(script,async server=>{
      for(const {q,method} of expected[row.name].results){
        const response=await fetch(new URL('/?q='+encodeURIComponent(q),server),{method});
        const body=await response.text();
        actual.push({q,method,status:response.status,headers:picked(response),body});
      }
    });
    assert.deepEqual(actual,expected[row.name].results,row.file);
    tested.push({file:row.file,requests:actual.length,sha256:createHash('sha256').update(JSON.stringify(actual)).digest('hex')});
}
console.log(JSON.stringify({node:process.version,miniflare:JSON.parse(readFileSync('node_modules/miniflare/package.json')).version,environment,tested},null,2));
