import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
import { createHash } from 'node:crypto';
import { build, transform, version as esbuildVersion } from 'esbuild';
import { rollup, VERSION as rollupVersion } from 'rollup';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import { build as viteBuild, version as viteVersion } from 'vite';
const names=['escape-root','escape-subpath','root-value','subpath-value','sync-root','sync-subpath',
  'auto','dev','buffered-native','ordered','resolved','progressive','a11y','mixed','dynamic','unused'];
mkdirSync('out',{recursive:true});
const root=process.cwd(), fixture = name=>resolve('fixtures',name+(name==='auto'?'.tsx':'.mjs'));
const evidence={node:process.version,esbuild:esbuildVersion,rollup:rollupVersion,vite:viteVersion,
    resolver:JSON.parse(readFileSync('node_modules/@rollup/plugin-node-resolve/package.json')).version,
    results:[],negative:{}};
const size=code=>({raw:Buffer.byteLength(code),gzip:gzipSync(code,{level:9}).length,
    br:brotliCompressSync(code,{params:{[constants.BROTLI_PARAM_QUALITY]:11}}).length,
    sha256:createHash('sha256').update(code).digest('hex')});
const normalize=id=>relative(root,id).replaceAll('\\','/');
const record=(name,tool,condition,code,unminified,imports,retained)=>{
    const file=tool+'-'+condition+'-'+name+'.mjs';
    writeFileSync(resolve('out',file),code);
    evidence.results.push({name,tool,condition,file,min:size(code),unmin:size(unminified),imports,retained,
        swap:code.includes('window.$lume'),diagnostic:code.includes('Click handler on non-interactive'),
        plugin:code.includes('explicit-app-plugin')});
};
const jsx={jsx:'automatic',jsxImportSource:'lume-ssr'};
for (const name of names) {
  const input=fixture(name);
  for(const platform of ['browser','node']) {
    const options={entryPoints:[input],bundle:true,format:'esm',platform,target:'es2022',write:false,metafile:true,
      legalComments:'none',...jsx,conditions:platform==='browser'?['worker','browser']:['node']};
    const raw=await build({...options,minify:false});
    const min=await build({...options,minify:true});
    const meta=Object.values(min.metafile.outputs)[0];
    record(name,'esbuild',platform,min.outputFiles[0].text,raw.outputFiles[0].text,
      meta.imports.map(x=>x.path),Object.entries(meta.inputs).filter(([,v])=>v.bytesInOutput>0).map(([p,v])=>[p,v.bytesInOutput]));
  }
  for(const condition of ['worker','node']) {
    const b=await rollup({input,plugins:[{
      name:'tsx-syntax-only',
      async transform(code,id){if(id.endsWith('.tsx'))return (await transform(code,{loader:'tsx',format:'esm',target:'es2022',...jsx})).code;}
    },nodeResolve({browser:condition==='worker',exportConditions:condition==='worker'?['worker','browser']:['node']})]});
    try {
      const {output:[chunk]}=await b.generate({format:'es'});
      const min=await transform(chunk.code,{format:'esm',target:'es2022',minify:true,legalComments:'none'});
      record(name,'rollup',condition,min.code,chunk.code,[...chunk.imports,...chunk.dynamicImports],
        Object.entries(chunk.modules).filter(([,v])=>v.renderedLength>0).map(([p,v])=>[normalize(p),v.renderedLength]));
    }finally{await b.close();}
  }
  for(const condition of ['external','node','worker']) {
    const config={configFile:false,root,logLevel:'silent',mode:'production',esbuild:jsx,
      build:{ssr:input,write:false,target:'es2022',minify:'esbuild',assetsInlineLimit:0,
          rollupOptions:{output:{format:'es',entryFileNames:'entry.mjs'}}},
      ssr:{target:condition==='worker'?'webworker':'node',...(condition==='external'?{}:{noExternal:condition==='worker'?true:['lume-ssr']})}};
    const result=await viteBuild(config);
    const unmin=await viteBuild({...config,build:{...config.build,minify:false}});
    const chunk=result.output.find(o=>o.type==='chunk'), raw=unmin.output.find(o=>o.type==='chunk');
    assert.equal(result.output.length,1);
    record(name,'vite',condition,chunk.code,raw.code,[...chunk.imports,...chunk.dynamicImports],
      Object.entries(chunk.modules).filter(([,v])=>v.renderedLength>0).map(([p,v])=>[normalize(p),v.renderedLength]));
  }
}
for(const row of evidence.results){
    if(row.condition!=='external'){
        assert.deepEqual(row.imports,[],row.file);
        assert(row.retained.every(([p])=>p.startsWith('fixtures/')||p.startsWith('node_modules/lume-ssr/src/')),row.file);
    }else assert(row.imports.every(p=>p==='lume-ssr'||p.startsWith('lume-ssr/')),row.file);
    if(row.name==='unused'&&row.condition!=='external')assert(!row.retained.some(([p])=>p.includes('lume-ssr')),row.file);
    if(!['progressive','resolved','dynamic'].includes(row.name))assert(!row.swap,row.file);
    if(!['a11y','dynamic'].includes(row.name))assert(!row.diagnostic,row.file);
    if(row.name==='mixed')assert(row.plugin,row.file);
}
try{
    await build({entryPoints:[resolve('fixtures/node-negative.mjs')],bundle:true,platform:'browser',format:'esm',write:false,logLevel:'silent'});
    throw Error('Expected esbuild browser to reject the Node builtin');
}catch(e){assert.match(String(e),/node:fs/);evidence.negative.esbuildNodeBuiltinRejected=true;}
// Disabling module side effects globally can delete the application's own setup import.
const aggressive=await rollup({input:fixture('mixed'),treeshake:{moduleSideEffects:false},plugins:[nodeResolve()]});
try {
    const {output:[chunk]}=await aggressive.generate({format:'es'});
    assert(!chunk.code.includes('explicit-app-plugin'));
    writeFileSync('out/unsafe-global-shake.mjs',chunk.code);
    evidence.negative.unsafeGlobalModuleSideEffectsDropsAppSetup=true;
}finally{await aggressive.close();}
// Syntax-only emitted module for actual installed unbundled TSX comparison.
writeFileSync('fixtures/auto-source.mjs',(await transform(readFileSync('fixtures/auto.tsx','utf8'),{loader:'tsx',format:'esm',target:'es2022',...jsx})).code);
console.log(JSON.stringify(evidence,null,2));
