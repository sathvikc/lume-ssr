// Arguments: absolute baseline/candidate consumer roots and tools directory.
import assert from 'node:assert/strict';
import { copyFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
const [baseline,candidate,tools]=process.argv.slice(2);
const hosts=[process.execPath,join(tools,'node_modules/node-linux-x64/bin/node')];
const compilers=['typescript','typescript59'];
const records=[];
for(const root of [baseline,candidate]){
    copyFileSync(new URL('view.tsx',import.meta.url),join(root,'view.tsx'));
    writeFileSync(join(root,'package.json'),'{"private":true,"type":"module"}');
    for(const compiler of compilers)for(const resolution of ['NodeNext','Bundler'])for(const jsx of ['react','react-jsx','react-jsxdev']){
        const flags=jsx==='react'?['--jsxFactory','h']:['--jsxImportSource','lume-ssr'];
        const tsc=join(tools,'node_modules',compiler,'bin/tsc');
        const out=spawnSync(process.execPath,[tsc,'--strict','--target','ES2022','--module',resolution==='NodeNext'?'NodeNext':'ESNext',
            '--moduleResolution',resolution,'--jsx',jsx,...flags,'view.tsx'],{cwd:root,encoding:'utf8'});
        assert.equal(out.status,0,out.stdout+out.stderr);
        for(const host of hosts){
            const result=spawnSync(host,['--unhandled-rejections=strict','view.js'],{cwd:root,encoding:'utf8'});
            if(root===baseline){assert.notEqual(result.status,0);assert.match(result.stderr,/Invalid tag name: "inventory-card_v2"/);}
            else assert.equal(result.status,0,result.stderr);
            records.push({variant:root===baseline?'baseline':'candidate',compiler,resolution,jsx,host:spawnSync(host,['-v'],{encoding:'utf8'}).stdout.trim(),compiled:true,rendered:result.status===0});
        }
    }
}
console.log(JSON.stringify(records,null,2));
