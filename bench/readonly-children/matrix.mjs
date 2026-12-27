import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const [consumer,tools,phase]=process.argv.slice(2);
assert.ok(['baseline','candidate'].includes(phase));
for(const name of ['probe.tsx','negative.tsx','read-side.ts','read-side-migration.ts'])
    copyFileSync(new URL(name,import.meta.url),join(consumer,name));
const hosts=[process.execPath,join(tools,'node_modules/node-linux-x64/bin/node')];
const hash=s=>createHash('sha256').update(s).digest('hex');
const results=[];let expected;
for(const compiler of ['typescript','typescript59'])for(const resolution of ['NodeNext','Bundler'])for(const jsx of ['react','react-jsx','react-jsxdev']){
    const flags=jsx==='react'?['--jsxFactory','h','--jsxFragmentFactory','Fragment']:['--jsxImportSource','lume-ssr'];
    const tsc=join(tools,'node_modules',compiler,'bin/tsc');
    const base=['--strict','--target','ES2022','--module',resolution==='NodeNext'?'NodeNext':'ESNext','--moduleResolution',resolution,'--jsx',jsx,...flags,'--pretty','false'];
    const compile=(file,noEmit=false)=>spawnSync(process.execPath,[tsc,...base,...(noEmit?['--noEmit']:[]),file],{cwd:consumer,encoding:'utf8'});
    const valid=compile('probe.tsx');
    if(phase==='candidate')assert.equal(valid.status,0,valid.stdout+valid.stderr);
    else assert.notEqual(valid.status,0,'Baseline unexpectedly compiled');
    const diagnostics=valid.stdout.split('\n').filter(line=>/^probe\.tsx\(\d+,\d+\): error TS/.test(line));
    const negative=compile('negative.tsx',true);assert.equal(negative.status,0,negative.stdout+negative.stderr);
    const oldRead=compile('read-side.ts',true),newRead=compile('read-side-migration.ts',true);
    assert.equal(newRead.status,0,newRead.stdout+newRead.stderr);
    if(phase==='baseline')assert.equal(oldRead.status,0,oldRead.stdout+oldRead.stderr);
    else{assert.notEqual(oldRead.status,0);assert.match(oldRead.stdout,/readonly/);}
    const outputs=[];
    for(const host of hosts){
        const run=spawnSync(host,['--unhandled-rejections=strict','probe.js'],{cwd:consumer,encoding:'utf8'});
        assert.equal(run.status,0,run.stderr);const output=JSON.parse(run.stdout);
        expected??=output;assert.deepEqual(output,expected);
        outputs.push({host:spawnSync(host,['-v'],{encoding:'utf8'}).stdout.trim(),sha256:hash(run.stdout)});
    }
    results.push({compiler,resolution,jsx,diagnostics,diagnosticSha256:hash(valid.stdout),negativeControls:true,
        readSideDiagnostic:oldRead.stdout.split('\n').filter(line=>/^read-side\.ts\(/.test(line)),migration:true,outputs});
}
console.log(JSON.stringify({phase,expected,results},null,2));
