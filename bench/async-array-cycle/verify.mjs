import assert from 'node:assert/strict';
import { fork, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const [node=process.execPath, expected='candidate']=process.argv.slice(2);
const version=JSON.parse(await readFile(new URL('node_modules/lume-ssr/package.json',import.meta.url),'utf8')).version;
const report={version,host:spawnSync(node,['-v'],{encoding:'utf8'}).stdout.trim(),mode:expected,cases:{}};
for(const mode of ['root','child','ordered','progressive']){
    // This heap/deadline guard belongs ONLY to the test worker.
    const worker=fork(new URL('worker.mjs',import.meta.url),[mode],{
        execPath:node,execArgv:['--unhandled-rejections=strict','--max-old-space-size=96'],silent:true
    });
    let stderr='';
    worker.stderr.on('data',chunk=>stderr+=chunk);
    const messages=new Map(),waiters=new Map();
    const exit=new Promise(resolve=>worker.once('exit',(code,signal)=>resolve({code,signal})));
    worker.on('message',message=>{messages.set(message.type,message);waiters.get(message.type)?.(message);});
    const get=type=>messages.has(type)?Promise.resolve(messages.get(type)):
        Promise.race([new Promise(resolve=>waiters.set(type,resolve)),
            exit.then(result=>{throw Error('Worker exited before '+type+': '+JSON.stringify(result));})]);
    const timeout=setTimeout(()=>worker.kill('SIGKILL'),15000);timeout.unref();
    try{
        const {origin}=await get('ready');
        const good=await fetch(origin+'/valid');
        assert.equal(good.status,200);
        const valid=Buffer.from(await good.arrayBuffer());
        // Every occurrence in the finite shared DAG must render, not dedupe.
        assert.equal(valid.toString().split('<b>Tea &amp; &lt;coffee&gt;</b>').length-1,9);
        const validBody={bytes:valid.length,sha256:createHash('sha256').update(valid).digest('hex')};
        const independent=await fetch(origin+'/healthy');
        const reader=independent.body.getReader(),first=await reader.read();
        assert.equal(new TextDecoder().decode(first.value),'<main>Independent request: ');
        const goodRest=(async()=>{let body='';for(;;){
            const item=await reader.read();if(item.done)return {complete:true,body};
            body+=new TextDecoder().decode(item.value);
        }})().catch(()=>({complete:false}));
        let shellResolve,shellReject;
        const shell=mode==='progressive'?new Promise((resolve,reject)=>{shellResolve=resolve;shellReject=reject;}):null;
        const bad=fetch(origin+'/cycle').then(async response=>{
            if(mode!=='progressive'){
                try{return {status:response.status,complete:true,body:await response.text()};}
                catch{return {status:response.status,complete:false};}
            }
            const stream=response.body.getReader();let body='',seen=false;
            try{
                for(;;){
                    const part=await stream.read();if(part.done)break;
                    body+=new TextDecoder().decode(part.value);
                    if(!seen&&body.includes('Waiting')&&body.includes('</script>')){
                        seen=true;assert.equal(response.status,200);shellResolve();
                    }
                }
                return {status:response.status,complete:true,body};
            }catch(error){
                if(!seen)shellReject(error);
                return {status:response.status,complete:false};
            }
        }).catch(error=>{shellReject?.(error);return {complete:false};});
        await get('started');
        if(shell){await shell;worker.send('start-cycle');await get('cycle-started');}
        worker.send('release');
        if(expected==='baseline'){
            const deadline=200;
            const outcome=await Promise.race([
                Promise.all([goodRest,bad]).then(result=>({kind:'finished',result})),
                exit.then(result=>({kind:'worker-exit',result})),
                new Promise(resolve=>setTimeout(()=>resolve({kind:'deadline'}),deadline))
            ]);
            assert.notEqual(outcome.kind,'finished',JSON.stringify(outcome));
            if(outcome.kind==='deadline')worker.kill('SIGKILL');
            const stopped=await exit;
            assert.equal((await goodRest).complete,false);
            const failedBody=await bad;
            report.cases[mode]={validBody,deadlineMs:deadline,stopped:outcome.kind,workerExit:stopped,
                independentComplete:false,brokenComplete:failedBody.complete,failedCallback:messages.has('failed'),shellObserved:mode==='progressive'};
        }else{
            const failure=await get('failed');
            assert.equal(failure.name,'TypeError');assert.match(failure.message,/cyclic asynchronous render array/i);
            assert.equal(failure.returns,mode==='ordered'?1:0);
            assert.equal(failure.completion,0);assert.equal(failure.recoveries,mode==='progressive'?1:0);
            const completed=await goodRest;assert.deepEqual(completed,{complete:true,body:'complete</main>'});
            const badBody=await bad;
            if(mode==='progressive')assert.deepEqual(badBody,{status:200,complete:false});
            else assert.deepEqual(badBody,{status:500,complete:true,body:'Unable to render'});
            worker.send('reject-late');await get('observed');
            worker.send('close');assert.deepEqual(await exit,{code:0,signal:null});assert.equal(stderr,'');
            report.cases[mode]={validBody,primary:badBody,independentComplete:true,
                failure:{name:failure.name,message:failure.message,returns:failure.returns,completion:failure.completion,recoveries:failure.recoveries},
                lateRejectionObserved:true,shellObserved:mode==='progressive'};
        }
    }finally{clearTimeout(timeout);if(worker.exitCode===null&&worker.signalCode===null)worker.kill('SIGKILL');}
}
console.log(JSON.stringify(report,null,2));
