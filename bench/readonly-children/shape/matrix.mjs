import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const [consumer,tools,phase]=process.argv.slice(2);
assert.ok(['baseline','blocked','corrected'].includes(phase));
// Strip only the regression annotations to reproduce frozen raw diagnostics.
for(const name of ['unsafe','controls','conservative']){
    const source=readFileSync(new URL(name+'.tsx',import.meta.url),'utf8');
    writeFileSync(join(consumer,name+'.tsx'),source.replace(/^[ \t]*\/\/ @ts-expect-error[^\n]*\n/gm,''));
}
const hosts=[process.execPath,join(tools,'node_modules/node-linux-x64/bin/node')];
const results=[];
for(const compiler of ['typescript','typescript59'])for(const resolution of ['NodeNext','Bundler'])for(const jsx of ['react','react-jsx','react-jsxdev']){
    const flags=jsx==='react'?['--jsxFactory','h','--jsxFragmentFactory','Fragment']:['--jsxImportSource','lume-ssr'];
    const tsc=join(tools,'node_modules',compiler,'bin/tsc');
    const run=spawnSync(process.execPath,[tsc,'--strict','--target','ES2022','--module',resolution==='NodeNext'?'NodeNext':'ESNext','--moduleResolution',resolution,'--jsx',jsx,...flags,'--pretty','false','unsafe.tsx','controls.tsx','conservative.tsx'],{cwd:consumer,encoding:'utf8'});
    const diagnostics=run.stdout.split('\n').filter(line=>/^(unsafe|controls|conservative)\.tsx\(\d+,\d+\): error TS/.test(line));
    const count=name=>diagnostics.filter(line=>line.startsWith(name+'.tsx')).length;
    assert.equal(count('unsafe'),phase==='blocked'?0:6,JSON.stringify({compiler,resolution,jsx,phase,diagnostics}));
    if(phase==='corrected'){assert.equal(count('controls'),0,JSON.stringify(diagnostics));assert.equal(count('conservative'),9,JSON.stringify(diagnostics));}
    if(phase==='blocked')assert.equal(count('controls'),0,JSON.stringify(diagnostics));
    const outputs=[];
    for(const host of hosts){
        const unsafe=spawnSync(host,['--unhandled-rejections=strict','unsafe.js'],{cwd:consumer,encoding:'utf8'});
        const controls=spawnSync(host,['--unhandled-rejections=strict','controls.js'],{cwd:consumer,encoding:'utf8'});
        assert.equal(unsafe.status,0,unsafe.stderr);assert.equal(controls.status,0,controls.stderr);
        outputs.push({host:spawnSync(host,['-v'],{encoding:'utf8'}).stdout.trim(),unsafe:JSON.parse(unsafe.stdout),controls:JSON.parse(controls.stdout)});
    }
    results.push({compiler,resolution,jsx,diagnostics,outputs});
}
console.log(JSON.stringify({phase,results},null,2));
