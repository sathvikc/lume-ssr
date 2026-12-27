// Compare the same actual site with the locked and independently installed
// generators. All input/output and browser/server work stays local.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { createServer as freeSocket } from 'node:net';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';

const [oldSource,newSource,oldPacked,newPacked,archives,renderer,playwright,chrome,axe] = process.argv.slice(2);
assert.ok(axe,'Usage: adoption-044.mjs OLD_SOURCE_CLI NEW_SOURCE_CLI OLD_PACKED_CLI NEW_PACKED_CLI ARCHIVES INSTALLED_SSR PLAYWRIGHT CHROME AXE');
const site = dirname(fileURLToPath(import.meta.url));
const cli = {old:realpathSync(oldSource),new:realpathSync(newSource),oldPacked:realpathSync(oldPacked),newPacked:realpathSync(newPacked)};
const work=mkdtempSync(join(tmpdir(),'ssr-docs-044-'));
const {chromium}=await import(pathToFileURL(resolve(playwright)));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=file=>JSON.parse(readFileSync(file,'utf8'));
const env=base=>{const e={...process.env,LUME_DOCS_BASE:base};delete e.LUME_DOCS_SITE_URL;return e;};
const run=(cmd,args,cwd=site,e=process.env)=>execFileSync(cmd,args,{cwd,env:e,encoding:'utf8'}).trim();
const files=root=>Object.fromEntries((function walk(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):[join(dir,e.name)]);})(root)
    .map(p=>[relative(root,p),readFileSync(p)]).sort(([a],[b])=>a.localeCompare(b)));
const hashes=root=>Object.fromEntries(Object.entries(files(root)).map(([path,bytes])=>[path,hash(bytes)]));
const route=file=>file==='index.html'?'':file.endsWith('/index.html')?file.slice(0,-10):file;
const binary=file=>/\.(png|jpg|jpeg|gif|webp|ico)$/i.test(file);
const encode=(bytes,file,encoding)=>binary(file)||encoding==='identity'?bytes:encoding==='gzip'?gzipSync(bytes,{level:6}):brotliCompressSync(bytes,{params:{[constants.BROTLI_PARAM_QUALITY]:4}});
const totals=root=>Object.fromEntries(['identity','gzip','br'].map(encoding=>[encoding,Object.entries(files(root)).reduce((sum,[file,buf])=>sum+encode(buf,file,encoding).length,0)]));
const versions={old:'0.39.2',new:'0.44.0'};
const receipt={source:'55b13bbccd17f71ad687c7df64c6772e20dc0501',node:process.version,archives:{},vendor:{},builds:[],mounts:{},timings:[]};
for(const version of ['0.39.2','0.44.0','0.9.2']){
    const name=version==='0.9.2'?'lume-ssr':'lume-docs';
    const filename=name+'-'+version+'.tgz';
    receipt.archives[filename]=hash(readFileSync(join(archives,filename)));
}
assert.deepEqual(receipt.archives,{
    'lume-docs-0.39.2.tgz':'24b50c8e6d0fde076038491e7691f4c20bcf20c6a42af7a13cf71242bed66190',
    'lume-docs-0.44.0.tgz':'85c9d0ad3d7e3fdcc1bbc745c9a54591259025e33b23a088e2fc370946ac901f',
    'lume-ssr-0.9.2.tgz':'8e3777b2408476c0ad8be5b8d7e534c26816260284fb1b4e07539fbaef8bf466'
});
for(const variant of ['old','new']){
    const source=dirname(dirname(cli[variant])),packed=dirname(dirname(cli[variant+'Packed']));
    assert.equal(json(join(source,'package.json')).version,versions[variant]);
    assert.equal(json(join(packed,'package.json')).version,versions[variant]);
    const vendor={};
    for(const name of ['ssr','lume-js']){
        const info=json(join(source,'vendor',name,'provenance.json'));
        assert.deepEqual(info,json(join(packed,'vendor',name,'provenance.json')));
        for(const [file,expected] of Object.entries(info.sha256)){
            for(const dir of [source,packed])assert.equal(hash(readFileSync(join(dir,'vendor',name,file))),expected);
        }
        vendor[name]=info;
    }
    receipt.vendor[variant]=vendor;
}
assert.deepEqual(receipt.vendor.old['lume-js'],receipt.vendor.new['lume-js']);
assert.equal(json(join(renderer,'node_modules/lume-ssr/package.json')).version,'0.9.2');
receipt.installedRenderer=run(process.execPath,['--input-type=module','-e',"import {h,renderToString} from 'lume-ssr';console.log(await renderToString(h('p',null,'Tea & coffee')))"],resolve(renderer));
assert.equal(receipt.installedRenderer,'<p>Tea &amp; coffee</p>');
run(process.execPath,['site/prepare.mjs'],dirname(site));

async function preview(tool,base,callback){
    const sock=freeSocket();
    await new Promise(r=>sock.listen(0,'127.0.0.1',r));
    const port=sock.address().port;await new Promise(r=>sock.close(r));
    const origin='http://127.0.0.1:'+port;
    const child=spawn(process.execPath,[tool,'preview',String(port)],{cwd:site,env:env(base),stdio:'ignore'});
    try{
        let ready=false;
        for(let i=0;i<100;i++){
            try{const res=await fetch(origin+base);await res.arrayBuffer();if(res.ok){ready=true;break;}}catch{}
            if(child.exitCode!==null)break;
            await new Promise(r=>setTimeout(r,100));
        }
        assert.ok(ready,'Preview failed to start');
        return await callback(origin);
    }finally{
        if(child.exitCode===null){const exited=once(child,'exit');child.kill();await exited;}
    }
}
const browser=await chromium.launch({executablePath:resolve(chrome),chromiumSandbox:true});
receipt.browser=browser.version();
async function localContext(origin,options){
    const ctx=await browser.newContext(options),outside=[];
    await ctx.route('**/*',r=>{if(new URL(r.request().url()).origin===origin)return r.continue();outside.push(r.request().url());return r.abort();});
    return {ctx,outside};
}
async function browserAudit(origin,base,root){
    const html=Object.keys(files(root)).filter(p=>p.endsWith('.html')).sort();
    const reading=[],scans=[],search=[];
    for(const [width,colorScheme] of [[320,'light'],[1280,'dark']]){
        const viewport={width,height:850};
        const {ctx,outside}=await localContext(origin,{viewport,colorScheme,javaScriptEnabled:false});
        try{
            const page=await ctx.newPage();
            for(const file of html){
                const path=file==='404.html'?base+'missing-044/':base+route(file);
                const response=await page.goto(origin+path);
                assert.equal(response.status(),file==='404.html'?404:200);
                const state=await page.evaluate(()=>({
                    title:document.title,ids:[...document.querySelectorAll('[id]')].map(n=>n.id).sort(),
                    hrefs:[...document.querySelectorAll('a[href]')].map(n=>n.getAttribute('href')),
                    scripts:[...document.scripts].map(s=>s.getAttribute('src')),
                    overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),
                    language:document.documentElement.lang,
                    images:[...document.images].map(i=>[i.getAttribute('src'),i.alt,i.complete,i.naturalWidth])
                }));
                assert.equal(new Set(state.ids).size,state.ids.length);assert.equal(state.overflow,0,path);assert.equal(state.language,'en');
                if(file!=='_search/index.html')assert.deepEqual(state.scripts,[]);
                if(file==='examples/index.html')assert.deepEqual(state.images.map(i=>i.slice(2)),[[true,390]]);
                reading.push({file,width,ids:state.ids.length,links:state.hrefs.length,sha256:hash(JSON.stringify(state)),scripts:state.scripts.length});
            }
            await page.goto(origin+base+'_search/');
            const count=await page.locator('#search-results li').count();
            assert.equal(await page.locator('#search-results li:not([hidden])').count(),count);
            assert.equal(await page.locator('#search-controls').isVisible(),false);
            const first=page.locator('#search-results li a').first();
            const target=await first.evaluate(a=>a.href);
            await Promise.all([page.waitForURL(target),first.press('Enter')]);
            assert.deepEqual(outside,[]);
            search.push({width,staticCount:count,staticKeyboardTarget:new URL(target).pathname});
        }finally{await ctx.close();}
        const online=await localContext(origin,{viewport,colorScheme});
        try{
            const page=await online.ctx.newPage(),errors=[];
            page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(['warning','error'].includes(m.type()))errors.push(m.text());});
            await page.addInitScript(()=>{window.studyPageshow=[];addEventListener('pageshow',e=>window.studyPageshow.push(e.persisted));});
            const url=origin+base+'_search/';
            await page.goto(url);
            await page.waitForFunction(()=>!document.querySelector('#search-controls').hidden);
            await page.evaluate(()=>{window.studyRows=[...document.querySelector('#search-results').children];});
            const trace=[];
            const snap=async name=>{
                const state=await page.evaluate(()=>{const rows=[...document.querySelector('#search-results').children];return {
                    query:document.querySelector('#search-query').value,status:document.querySelector('#search-status').textContent,
                    sameNodes:rows.length===window.studyRows.length&&rows.every(n=>window.studyRows.includes(n)),
                    visible:rows.filter(n=>!n.hidden).map(n=>n.querySelector('a').getAttribute('href')),
                    ordered:rows.map(n=>[n.querySelector('a').getAttribute('href'),n.hidden])
                };});
                trace.push({name,query:state.query,status:state.status,sameNodes:state.sameNodes,visible:state.visible.length,
                    visibleSha256:hash(JSON.stringify(state.visible)),orderSha256:hash(JSON.stringify(state.ordered))});
                return state;
            };
            await snap('initial');
            for(const query of ['renderToString','sequenceResponse','Suspense','cookie','zzzz-no-such-result','SEQUENCERESPONSE ']){
                await page.locator('#search-query').fill(query);
                await page.evaluate(()=>new Promise(requestAnimationFrame));
                await snap(query);
            }
            assert.equal(trace.find(x=>x.name==='zzzz-no-such-result').visible,0);
            assert.ok(trace.every(x=>x.sameNodes));
            assert.equal(trace.find(x=>x.name==='sequenceResponse').visibleSha256,trace.at(-1).visibleSha256);
            await page.locator('#search-clear').press('Space');
            await page.evaluate(()=>new Promise(requestAnimationFrame));
            await snap('clear');
            assert.equal(await page.evaluate(()=>document.activeElement.id),'search-query');
            assert.equal(trace[0].visible,trace.at(-1).visible);
            await page.locator('#search-query').fill('sequenceResponse');
            await page.evaluate(()=>new Promise(requestAnimationFrame));
            const before=await snap('before keyboard result');
            const target=await page.locator('#search-results li:not([hidden]) a').first().evaluate(a=>a.href);
            await Promise.all([page.waitForURL(target),page.locator('#search-results li:not([hidden]) a').first().press('Enter')]);
            await page.goBack();await page.waitForFunction(()=>document.querySelector('#search-query')?.value==='sequenceResponse');
            const back=await page.evaluate(()=>({query:document.querySelector('#search-query').value,status:document.querySelector('#search-status').textContent,
                visible:[...document.querySelectorAll('#search-results li:not([hidden]) a')].map(a=>a.getAttribute('href')),
                focused:document.activeElement.getAttribute('href'),pageshow:window.studyPageshow}));
            assert.deepEqual(back.visible,before.visible);assert.equal(back.status,before.status);
            assert.equal(back.focused,before.visible[0]);
            assert.deepEqual(errors,[]);assert.deepEqual(online.outside,[]);
            search.push({width,trace,clearFocus:'search-query',back:{...back,visible:back.visible.length,visibleSha256:hash(JSON.stringify(back.visible))}});
        }finally{await online.ctx.close();}
        // Scanner alone bypasses CSP; ordinary reading/search checks above do not.
        const audit=await localContext(origin,{viewport,colorScheme,bypassCSP:true});
        try{
            const page=await audit.ctx.newPage();
            for(const path of ['','examples/','_search/']){
                await page.goto(origin+base+path);
                if(path==='_search/')await page.waitForFunction(()=>!document.querySelector('#search-controls').hidden);
                await page.addScriptTag({path:resolve(axe)});
                const result=await page.evaluate(async()=>{
                    const r=await globalThis.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
                    const pick=x=>x.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}));
                    return {violations:pick(r.violations),incomplete:pick(r.incomplete),passes:r.passes.length};
                });
                scans.push({path,width,colorScheme,...result});
            }
        }finally{await audit.ctx.close();}
    }
    const blocked=await browser.newContext();
    try{
        await blocked.route('**/lume.global.js',r=>r.abort());
        const page=await blocked.newPage();await page.goto(origin+base+'_search/');
        const state=await page.evaluate(()=>({controlsHidden:document.querySelector('#search-controls').hidden,
            rows:document.querySelectorAll('#search-results li').length,visible:document.querySelectorAll('#search-results li:not([hidden])').length}));
        assert.equal(state.controlsHidden,true);assert.equal(state.rows,state.visible);
        search.push({runtimeBlocked:state});
    }finally{await blocked.close();}
    return {reading,search,scans};
}

async function transfer(root,base,encoding){
    const requests=[];
    const server=createServer((req,res)=>{
        const pathname=new URL(req.url,'http://127.0.0.1').pathname;
        if(!pathname.startsWith(base)){res.writeHead(404).end();return;}
        let file=pathname.slice(base.length);if(!file||file.endsWith('/'))file+='index.html';
        const path=resolve(root,file);
        if(!path.startsWith(root+'/')||!existsSync(path)){res.writeHead(404).end();return;}
        const raw=readFileSync(path),body=encode(raw,file,encoding);
        const type={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png'}[extname(file)]??'application/octet-stream';
        requests.push({path:pathname,raw:raw.length,encoded:body.length});
        res.writeHead(200,{'content-type':type,'content-length':body.length,'cache-control':'no-store',
            ...(binary(file)||encoding==='identity'?{}:{'content-encoding':encoding}),vary:'Accept-Encoding'});
        res.end(body);
    });
    server.listen(0,'127.0.0.1');await once(server,'listening');
    const origin='http://127.0.0.1:'+server.address().port,results=[];
    try{
        for(const path of ['','examples/','_search/']){
            const ctx=await browser.newContext({viewport:{width:1280,height:850}});
            try{
                const page=await ctx.newPage(),start=requests.length;
                await page.goto(origin+base+path);await page.waitForLoadState('networkidle');
                const actual=requests.slice(start);
                const timing=await page.evaluate(()=>[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')]
                    .map(e=>({path:new URL(e.name).pathname,raw:e.decodedBodySize,encoded:e.encodedBodySize})));
                const sort=xs=>xs.sort((a,b)=>a.path.localeCompare(b.path));
                assert.deepEqual(sort(timing),sort(actual));
                const scripts=actual.filter(r=>r.path.endsWith('.js'));
                if(path!=='_search/')assert.deepEqual(scripts,[]);
                results.push({path,encoding,raw:actual.reduce((n,r)=>n+r.raw,0),encoded:actual.reduce((n,r)=>n+r.encoded,0),scripts,assets:actual});
            }finally{await ctx.close();}
        }
    }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
    return results;
}

async function sample(tool,base,command){
    const start=performance.now(),child=spawn(process.execPath,[tool,command],{cwd:site,env:env(base),stdio:'ignore'});
    let rss=0;
    const tick=setInterval(()=>{try{const m=/^VmRSS:\s+(\d+)/m.exec(readFileSync('/proc/'+child.pid+'/status','utf8'));if(m)rss=Math.max(rss,Number(m[1]));}catch{}},10);
    try{const [code]=await once(child,'exit');assert.equal(code,0);return {ms:Math.round(performance.now()-start),sampledPeakRSSKiB:rss};}
    finally{clearInterval(tick);}
}
try{
    for(const [name,base] of [['root','/'],['sub','/lume-ssr/']]){
        const roots={};
        for(const variant of ['old','new','oldPacked','newPacked']){
            const tool=cli[variant];
            const check=run(process.execPath,[tool,'check','--all-links'],site,env(base));
            const build=run(process.execPath,[tool,'build'],site,env(base));
            const previewAudit=run('python3',['verify.py',base,tool]);
            const target=join(work,name+'-'+variant);cpSync(join(site,'dist-docs'),target,{recursive:true});roots[variant]=target;
            receipt.builds.push({base,variant,check,build,previewAudit});
            if(variant.endsWith('Packed')){
                const gallery=JSON.parse(run(process.execPath,['verify-gallery.mjs',tool,base,resolve(playwright),resolve(chrome)],site,env(base)));
                const audit=await preview(tool,base,origin=>browserAudit(origin,base,target));
                (receipt.mounts[name]??={}).browser??={};
                receipt.mounts[name].browser[variant]={gallery,audit};
            }
        }
        const manifest=hashes(roots.old);
        for(const variant of ['new','oldPacked','newPacked'])assert.deepEqual(hashes(roots[variant]),manifest);
        assert.ok(!Object.hasOwn(manifest,'sitemap.xml'));
        for(const [file,bytes] of Object.entries(files(roots.old)))if(file.endsWith('.html'))assert.ok(!bytes.includes('rel="canonical"'));
        const m=receipt.mounts[name];
        m.manifest=manifest;m.wholeSite={old:totals(roots.old),new:totals(roots.new)};
        // Same bytes, same local browser interactions; no assumed perf gain.
        assert.deepEqual(m.browser.oldPacked,m.browser.newPacked);
        m.transfers={};
        for(const variant of ['oldPacked','newPacked']){
            m.transfers[variant]=[];
            for(const encoding of ['identity','gzip','br'])m.transfers[variant].push(...await transfer(roots[variant],base,encoding));
        }
        assert.deepEqual(m.transfers.oldPacked,m.transfers.newPacked);
        for(const command of ['check','build']){
            const samples={base,command,old:[],new:[]};
            for(let pair=0;pair<4;pair++)for(const variant of pair%2?['new','old']:['old','new'])samples[variant].push(await sample(cli[variant],base,command));
            receipt.timings.push(samples);
        }
    }
    console.log(JSON.stringify(receipt,null,2));
}finally{await browser.close();rmSync(work,{recursive:true,force:true});}
