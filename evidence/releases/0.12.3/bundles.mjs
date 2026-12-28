import { createHash } from 'node:crypto';
import { gzipSync,brotliCompressSync } from 'node:zlib';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const [before,after,tools]=process.argv.slice(2);
const { build, version }=await import(pathToFileURL(resolve(tools,'node_modules/esbuild/lib/main.js')));
const fixtures={
    plain:"import { h, renderToString } from 'lume-ssr'; export default () => new Response(renderToString(h('p',null,'<report>')));",
    inspect:"import { h, renderToString, use } from 'lume-ssr'; use({name:'inspect',element(tag){if(typeof tag !== 'string')throw Error('Invalid tag')}}); export default () => new Response(renderToString(h('p',null,'<report>')));",
    replace:"import { h, renderToString, use } from 'lume-ssr'; use({name:'replace',element(tag,_props,children){if(tag==='p')return {children:[...children]}}}); export default () => new Response(renderToString(h('p',null,'<report>')));"
};
const results={};
for(const [side,path] of Object.entries({before,after})){
    results[side]={};
    for(const [id,contents] of Object.entries(fixtures)){
        const result=await build({stdin:{contents,resolveDir:resolve(path),sourcefile:'fixture.js'},bundle:true,minify:true,write:false,format:'esm',platform:'browser',target:'es2022',metafile:true});
        const bytes=result.outputFiles[0].contents;
        const exports=await import('data:text/javascript;base64,'+Buffer.from(bytes).toString('base64')+'#'+side+'-'+id);
        const html=await exports.default().text();
        assert.equal(html,'<p>&lt;report&gt;</p>');
        const imported=Object.values(result.metafile.outputs).flatMap(output=>output.imports);
        assert.deepEqual(imported,[]);
        results[side][id]={raw:bytes.length,gzip:gzipSync(bytes).length,brotli:brotliCompressSync(bytes).length,sha256:createHash('sha256').update(bytes).digest('hex'),html,externalImports:imported.length};
    }
}
console.log(JSON.stringify({esbuild:version,node:process.version,target:'ES2022 standalone minified ESM executed on Node (web-standard Response); server/worker bundle not browser transfer',results},null,2));
