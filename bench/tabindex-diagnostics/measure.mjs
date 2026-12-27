// Arguments: independently installed baseline and candidate consumer dirs.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const [first,second]=process.argv.slice(2);
async function load(root){
    const imp=path=>import(pathToFileURL(join(root,'node_modules/lume-ssr',path)));
    const api=await imp('src/index.js'), {createInventoryHandler}=await imp('examples/inventory/app.mjs');
    const handle=createInventoryHandler();
    return {api,handle};
}
const a=await load(first), b=await load(second);
const paths=['/','/?q=Tea','/?q=%3Cscript%3E%26','/request?item=tea','/request?item=filter'];
async function pages({handle}){
    let bytes=0;const hash=createHash('sha256');
    for(const path of paths){const response=await handle(new Request('http://localhost'+path));
        assert.equal(response.status,200);const body=await response.text();bytes+=Buffer.byteLength(body);hash.update(body);}
    return {bytes,digest:hash.digest('hex')};
}
const expected=await pages(a);assert.deepEqual(await pages(b),expected);
const results={node:process.version,expected,count:500,variants:{}};
for(const enabled of [false,true]){
    async function sample(renderer){
        let warns=0;
        if(enabled)renderer.api.enableA11yWarnings(()=>warns++);
        try{
            for(let i=0;i<100;i++)assert.deepEqual(await pages(renderer),expected);
            globalThis.gc?.();
            const start=performance.now(),cpu=process.cpuUsage();
            for(let i=0;i<500;i++)assert.deepEqual(await pages(renderer),expected);
            const delta=process.cpuUsage(cpu);
            return {wallMs:performance.now()-start,cpuMs:(delta.user+delta.system)/1000,warns,heapBytes:process.memoryUsage().heapUsed,maxRSSKiB:process.resourceUsage().maxRSS};
        }finally{renderer.api.disableA11yWarnings();}
    }
    const pairs=[];
    for(let i=0;i<6;i++){
        let x,y;
        if(i%2){y=await sample(b);x=await sample(a);}else{x=await sample(a);y=await sample(b);}
        pairs.push({a:x,b:y});
    }
    results.variants[enabled?'enabled':'disabled']=pairs;
}
console.log(JSON.stringify(results,null,2));
