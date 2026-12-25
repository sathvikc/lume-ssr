import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { get } from 'node:http';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { cpus, arch, platform, release } from 'node:os';
import { fileURLToPath } from 'node:url';
import { count,item,expectedRow,expectedShell,expectedTail } from './fixture.mjs';

const serverFile=fileURLToPath(new URL('./server.mjs',import.meta.url));
const ids=['f1','f2','f3','f4','s1','s2','d1','d2'];
const firstRow=(id)=>Buffer.from(expectedShell+expectedRow(item(id,1)));
const reference=(id,length=Infinity,limit=count)=>{
    let bytes=0;
    const hash=createHash('sha256');
    function update(text){const b=Buffer.from(text);const n=Math.min(b.length,length-bytes);if(n>0){hash.update(b.subarray(0,n));bytes+=n;}}
    update(expectedShell);
    for(let i=1;i<=limit&&bytes<length;i++)update(expectedRow(item(id,i)));
    if(bytes<length)update(expectedTail);
    return {bytes,sha256:hash.digest('hex')};
};
const expected=new Map(ids.map(id=>[id,reference(id)]));
async function control(origin,path) {
    const response=await fetch(origin+path,{signal:AbortSignal.timeout(3000)});
    assert.equal(response.status,200,path);
    return path==='/begin'?response.text():response.json();
}
function receive(origin,id,warm=false) {
    return new Promise((resolve,reject)=>{
        const hash=createHash('sha256'),start=performance.now(),first=firstRow(id);
        let bytes=0,prefix=Buffer.alloc(0),firstMs=null,pauses=0,pausedAt=null,nextPause=512*1024,timer,settled=false;
        const request=get(origin+'/report?id='+id,{agent:false,headers:{'accept-encoding':'identity'}},res=>{
            assert.equal(res.statusCode,200);
            assert.match(res.headers['content-security-policy'],/script-src 'none'/);
            let aborted=false;
            const finish=()=>{
                if(settled)return;settled=true;clearTimeout(timer);
                resolve({id,bytes,sha256:hash.digest('hex'),firstMs,totalMs:performance.now()-start,pauses,pausedAt,complete:res.complete,aborted});
            };
            res.on('error',error=>{if(!id.startsWith('d'))reject(error);else finish();});
            res.on('aborted',()=>{aborted=true;if(!id.startsWith('d'))reject(Error('Unexpected aborted '+id));else finish();});
            res.on('end',finish);
            res.on('data',chunk=>{
                bytes+=chunk.length;hash.update(chunk);
                if(firstMs===null){
                    prefix=Buffer.concat([prefix,chunk.subarray(0,Math.max(0,first.length-prefix.length))]);
                    if(prefix.length===first.length){
                        assert.deepEqual(prefix,first,id+' first row');firstMs=performance.now()-start;
                        if(id.startsWith('d')){request.destroy();return;}
                        if(id.startsWith('s')){
                            pausedAt=bytes;pauses++;res.pause();timer=setTimeout(()=>res.resume(),200);return;
                        }
                    }
                }
                if(id.startsWith('s')&&bytes>=nextPause){
                    nextPause=(Math.floor(bytes/(512*1024))+1)*(512*1024);
                    pauses++;res.pause();timer=setTimeout(()=>res.resume(),20);
                }
            });
        });
        request.setTimeout(15000,()=>request.destroy(Error('client timeout')));
        request.on('error',reject);
    });
}
async function trial(mode) {
    const child=spawn(process.execPath,['--expose-gc','--unhandled-rejections=strict',serverFile,mode],{stdio:['ignore','pipe','pipe']});
    let stderr='',stdout='';
    child.stderr.on('data',d=>stderr+=d);
    const deadline=setTimeout(()=>child.kill('SIGKILL'),20000);
    try {
        const {origin}=await new Promise((resolve,reject)=>{
            child.stdout.on('data',d=>{stdout+=d;if(stdout.includes('\n')){try{resolve(JSON.parse(stdout.split('\n')[0]));}catch(e){reject(e);}}});
            child.on('error',reject);child.on('exit',code=>reject(Error('server exit '+code+' '+stderr)));
        });
        for(const id of ['warm1','warm2']){
            const r=await receive(origin,id,true),wanted=reference(id,Infinity,128);
            assert.equal(r.bytes,wanted.bytes);assert.equal(r.sha256,wanted.sha256);
        }
        await control(origin,'/begin');
        const t=performance.now(),jobs=ids.map(id=>receive(origin,id));
        // Independent observation while slow clients are initially paused.
        await sleep(120);
        const midway=await control(origin,'/state');
        const clients=await Promise.all(jobs),wallMs=performance.now()-t;
        let final;
        for(let i=0;i<100;i++){const s=await control(origin,'/state');if(s.active===0&&s.live===0){final=await control(origin,'/end');break;}await sleep(10);}
        assert(final,'all producers released');
        for(const client of clients){
            const canceled=client.id.startsWith('d');
            const wanted=canceled?reference(client.id,client.bytes):expected.get(client.id);
            assert.equal(client.bytes,wanted.bytes);assert.equal(client.sha256,wanted.sha256);
            assert(client.firstMs!==null);assert.equal(client.complete,!canceled);
            if(canceled)assert(client.bytes<expected.get(client.id).bytes);
            const s=final.requests.find(r=>r.id===client.id);
            assert.equal(s.opened,1);assert.equal(s.released,1);
            assert.equal(s.completed,!canceled);assert.equal(s.disconnected,canceled);
            assert.equal(s.aborted,canceled?1:0);
            if(!canceled)assert.equal(s.yielded,count);
            if(canceled)assert(s.yielded<count);
            assert.equal(s.failure,undefined);
        }
        assert.equal(final.active,0);assert.equal(final.live,0);assert.equal(final.requests.length,8);
        assert.equal(stderr,'');
        return {mode,wallMs,clients,midway,server:final};
    } finally {
        clearTimeout(deadline);
        if(child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited;}
    }
}
const output={node:process.version,platform:platform(),arch:arch(),kernel:release(),cpu:cpus()[0].model,rows:count,expected:Object.fromEntries(expected),runs:[]};
for(const [name,a,b,reverse] of [['confirm-1','manual','sequence',false],['confirm-2','manual','sequence',true],['duplicate-aa','manual','manual',false]]){
    const pairs=[];
    for(let i=0;i<5;i++){
        const ab=(i%2===0)!==reverse;
        const first=await trial(ab?a:b),second=await trial(ab?b:a);
        pairs.push({order:ab?'AB':'BA',a:ab?first:second,b:ab?second:first});
    }
    output.runs.push({name,pairs});
}
console.log(JSON.stringify(output,null,2));
