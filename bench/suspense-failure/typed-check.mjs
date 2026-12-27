// Compile the original view against the installed package in both compiler
// versions and all resolution/JSX modes. Run emitted output on both Node hosts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [consumer,tools]=process.argv.slice(2);
copyFileSync(new URL('view.tsx',import.meta.url),join(consumer,'view.tsx'));
const metadata=JSON.parse(readFileSync(join(consumer,'package.json'),'utf8'));
writeFileSync(join(consumer,'package.json'),JSON.stringify({...metadata,type:'module'},null,2));
const hosts=[process.execPath,join(tools,'node_modules/node-linux-x64/bin/node')];
const script=`
import { h, renderToString } from 'lume-ssr';
import { BrokenBoundary, GoodBoundary } from './view.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
const primary=Error('primary');
assert.throws(()=>renderToString(()=>h(BrokenBoundary,{fallback:Promise.reject(Error('unused')),primary})),err=>err===primary);
await new Promise(resolve=>setImmediate(resolve));
const html=await renderToString(h(GoodBoundary,null));
process.stdout.write(JSON.stringify({bytes:Buffer.byteLength(html),sha256:createHash('sha256').update(html).digest('hex')}));
`;
const results=[];let expected;
for(const compiler of ['typescript','typescript59'])for(const resolution of ['NodeNext','Bundler'])for(const jsx of ['react','react-jsx','react-jsxdev']){
    const flags=jsx==='react'?['--jsxFactory','h','--jsxFragmentFactory','Fragment']:['--jsxImportSource','lume-ssr'];
    const tsc=join(tools,'node_modules',compiler,'bin/tsc');
    const compile=spawnSync(process.execPath,[tsc,'--strict','--target','ES2022','--module',resolution==='NodeNext'?'NodeNext':'ESNext',
        '--moduleResolution',resolution,'--jsx',jsx,...flags,'view.tsx'],{cwd:consumer,encoding:'utf8'});
    assert.equal(compile.status,0,compile.stdout+compile.stderr);
    for(const host of hosts){
        const out=spawnSync(host,['--unhandled-rejections=strict','--input-type=module','-e',script],{cwd:consumer,encoding:'utf8'});
        assert.equal(out.status,0,out.stderr);
        const actual=JSON.parse(out.stdout);expected??=actual;assert.deepEqual(actual,expected);
        results.push({compiler,resolution,jsx,host:spawnSync(host,['-v'],{encoding:'utf8'}).stdout.trim(),...actual});
    }
}
console.log(JSON.stringify({expected,results},null,2));
