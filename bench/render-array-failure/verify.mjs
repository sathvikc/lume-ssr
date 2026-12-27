import assert from 'node:assert/strict';
import { fork, execFileSync } from 'node:child_process';
import { get } from 'node:http';
import { once } from 'node:events';

const [node, phase] = process.argv.slice(2);
assert.ok(['baseline', 'candidate'].includes(phase));
const cases = [];
for (const mode of ['mapper', 'subpath', 'getter', 'root-control']) {
    const child = fork(new URL('worker.mjs', import.meta.url), [mode], {
        execPath: node, execArgv: ['--unhandled-rejections=strict'], stdio: ['ignore','pipe','pipe','ipc']
    });
    let stderr = '';
    child.stderr.on('data', chunk => { stderr += chunk; });
    const messages = [];
    child.on('message', message => messages.push(message));
    const exit = once(child, 'exit');
    const deadline = setTimeout(()=>child.kill('SIGKILL'),10000);
    const until = async kind => {
        while (!messages.some(m=>m.kind===kind)) {
            const reached = await Promise.race([
                once(child,'message').then(()=>true), exit.then(()=>false)
            ]);
            if (!reached) return null;
        }
        return messages.find(m=>m.kind===kind);
    };
    const {port} = await until('ready');
    function request(path) {
        let firstResolve;
        const first = new Promise(resolve=>{firstResolve=resolve;});
        const done = new Promise((resolve,reject)=>{
            const req=get('http://127.0.0.1:'+port+path, res=>{
                let body='';
                res.setEncoding('utf8');
                res.on('data',chunk=>{body+=chunk;firstResolve(body);});
                res.on('end',()=>resolve({status:res.statusCode,body,complete:res.complete}));
                res.on('aborted',()=>resolve({status:res.statusCode,body,complete:false}));
                res.on('error',()=>resolve({status:res.statusCode,body,complete:false}));
            });
            req.on('error',reject);
        });
        return {first,done};
    }
    const valid = await request('/valid').done;
    assert.equal(valid.body,'{"sync":"<li>Tea &amp; coffee</li><li>&lt;data&gt;</li>","calls":["Tea & coffee","<data>"]}');
    const independent=request('/independent');
    assert.equal(await independent.first,'first;');
    const broken=await request('/broken').done;
    assert.deepEqual(broken,{status:500,body:'row validation failed',complete:true});
    const caught=await until('primary');
    assert.deepEqual(caught,{kind:'primary',exact:true,calls:mode==='mapper'||mode==='subpath'?2:1,getterReads:0,lazyReads:0});
    child.send('reject');
    const settled=await until('settled');
    const shouldSurvive=phase==='candidate'||mode==='root-control';
    if(shouldSurvive) {
        assert.deepEqual(settled,{kind:'settled',calls:caught.calls,getterReads:0,lazyReads:0});
        child.send('complete');
    } else assert.equal(settled,null);
    const other=await independent.done;
    const [code,signal]=await exit;
    clearTimeout(deadline);
    assert.equal(code,shouldSurvive?0:1);
    assert.equal(signal,null);
    assert.deepEqual(other,{status:200,body:shouldSurvive?'first;last':'first;',complete:shouldSurvive});
    assert.equal(/secondary (renderer|foreign) rejection/.test(stderr),!shouldSurvive);
    const secondaryRejection = /secondary (renderer|foreign) rejection/.exec(stderr)?.[1] ?? null;
    if (!shouldSurvive && mode !== 'subpath') assert.equal(secondaryRejection,'renderer');
    cases.push({mode,valid,broken,caught,settled,other,code,secondaryRejection});
}
console.log(JSON.stringify({phase,node:execFileSync(node,['--version'],{encoding:'utf8'}).trim(),cases},null,2));
