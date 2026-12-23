import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { gzipSync, brotliCompressSync } from 'node:zlib';
const adapters={
  Lume:["lume-ssr/jsx-runtime","import {renderToString as render} from 'lume-ssr'","render(jsx('p',{title:'cart',children:s}))"],
  Kita:["@kitajs/html/jsx-runtime","","jsx('p',{title:'cart',safe:true,children:s})"],
  JAR:["jsx-async-runtime/jsx-runtime","import {jsxToString as render} from 'jsx-async-runtime'","render(jsx('p',{title:'cart',children:s}))"],
  Hono:["hono/jsx/jsx-runtime","","jsx('p',{title:'cart',children:s}).toString()"],
  Preact:["preact/jsx-runtime","import {renderToString as render} from 'preact-render-to-string'","render(jsx('p',{title:'cart',children:s}))"],
  React:["react/jsx-runtime","import {renderToStaticMarkup as render} from 'react-dom/server'","render(jsx('p',{title:'cart',children:s}))"]
};
const names=['lume-ssr','@kitajs/html','hono','jsx-async-runtime','preact','preact-render-to-string','react','react-dom','scheduler','csstype'];
function bytes(p){let sum=0;let files=0;for (const e of fs.readdirSync(p,{withFileTypes:true})) {if(e.name==='node_modules')continue;const q=path.join(p,e.name);if(e.isDirectory()){const r=bytes(q);sum+=r.sum;files+=r.files;}else if(e.isFile()){sum+=fs.statSync(q).size;files++}}return {sum,files}}
const result={packages:{},serverBundle:{}};
for(const n of names){let p=path.join('node_modules',n);let m=JSON.parse(fs.readFileSync(path.join(p,'package.json'),'utf8'));result.packages[n]={version:m.version,installed:bytes(p),dependencies:m.dependencies??{},peers:m.peerDependencies??{},optionalPeers:m.peerDependenciesMeta??{},engines:m.engines??{}};}
for(const [name,[entry,imp,render]] of Object.entries(adapters)) {
 const b=(await build({stdin:{contents:`import {jsx} from '${entry}';${imp};export const page=s=>${render};`,resolveDir:process.cwd()},bundle:true,minify:true,target:'node24',platform:'node',format:'cjs',write:false,define:{'process.env.NODE_ENV':'"production"'},logLevel:'silent'})).outputFiles[0].contents;
 result.serverBundle[name]={raw:b.length,gzip:gzipSync(b).length,brotli:brotliCompressSync(b).length};
}
console.log(JSON.stringify(result,null,2));
