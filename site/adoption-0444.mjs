// Compare the same actual site with the locked and independently installed
// generators. All input/output and browser/server work stays local.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { createServer as freeSocket } from 'node:net';
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';

const [oldSource,newSource,oldPacked,newPacked,archives,renderer,playwright,chrome,axe] = process.argv.slice(2);
assert.ok(axe,'Usage: adoption-0444.mjs OLD_SOURCE_CLI NEW_SOURCE_CLI OLD_PACKED_CLI NEW_PACKED_CLI ARCHIVES INSTALLED_SSR PLAYWRIGHT CHROME AXE');
const site = dirname(fileURLToPath(import.meta.url));
const cli = {old:realpathSync(oldSource),new:realpathSync(newSource),oldPacked:realpathSync(oldPacked),newPacked:realpathSync(newPacked)};
const work=mkdtempSync(join(tmpdir(),'ssr-docs-0444-'));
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
const versions={old:'0.44.0',new:'0.44.4'};
const receipt={source:'57823d3f92d34ffcac59476ad1ca08e23795eee0',node:process.version,archives:{},vendor:{},builds:[],mounts:{},timings:[]};
for(const version of ['0.44.0','0.44.4','0.10.1']){
    const name=version==='0.10.1'?'lume-ssr':'lume-docs';
    const filename=name+'-'+version+'.tgz';
    receipt.archives[filename]=hash(readFileSync(join(archives,filename)));
}
assert.deepEqual(receipt.archives,{
    'lume-docs-0.44.0.tgz':'85c9d0ad3d7e3fdcc1bbc745c9a54591259025e33b23a088e2fc370946ac901f',
    'lume-docs-0.44.4.tgz':'e04cf8262dc33a93638888b0f2207cfd62c96190b541b01899c0d065cadeb352',
    'lume-ssr-0.10.1.tgz':'d82048e112e5cfcf7171015772d033ee96add7d1e2b955523a43c6c744ef36ca'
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
assert.deepEqual(receipt.vendor.old,receipt.vendor.new);
assert.equal(json(join(renderer,'node_modules/lume-ssr/package.json')).version,'0.10.1');
receipt.installedRenderer=run(process.execPath,['--input-type=module','-e',"import {h,renderToString} from 'lume-ssr';console.log(await renderToString(h('p',null,'Tea & coffee')))"],resolve(renderer));
assert.equal(receipt.installedRenderer,'<p>Tea &amp; coffee</p>');
const ssrVendor=receipt.vendor.new.ssr;
for(const [file,expected] of Object.entries(ssrVendor.sha256)){
    const data=execFileSync('git',['show',ssrVendor.commit+':'+file],{cwd:dirname(site)});
    assert.equal(hash(data),expected,file);
}
const browserVendor=receipt.vendor.new['lume-js'];
assert.equal(hash(readFileSync(join(archives,'lume-js-2.8.0.tgz'))),browserVendor.tarballSha256);
assert.equal(hash(execFileSync('tar',['-xOzf',join(archives,'lume-js-2.8.0.tgz'),'package/dist/lume.global.js'])),browserVendor.upstreamGlobalSha256);
const cfg=(await import(pathToFileURL(join(site,'lume.config.mjs')))).default;
receipt.externalReference={commit:cfg.githubSource.commit,files:cfg.githubSource.externalFiles.length};
for(const file of cfg.githubSource.externalFiles)run('git',['cat-file','-e',cfg.githubSource.commit+':'+file],dirname(site));
run(process.execPath,['site/prepare.mjs'],dirname(site));

async function preview(tool,base,callback,command='preview'){
    const sock=freeSocket();
    await new Promise(r=>sock.listen(0,'127.0.0.1',r));
    const port=sock.address().port;await new Promise(r=>sock.close(r));
    const origin='http://127.0.0.1:'+port;
    const child=spawn(process.execPath,[tool,command,String(port)],{cwd:site,env:env(base),stdio:'ignore'});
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
async function tableFocus(page,origin,base){
    await page.goto(origin+base+'examples/');
    const total=await page.locator('article table td a').count(), focused=[];
    for(let i=0;i<250&&focused.length<total;i++){
        await page.keyboard.press('Tab');
        const item=await page.evaluate(()=>{
            const a=document.activeElement;if(!a.matches('article table td a'))return null;
            const table=a.closest('table'), bounds=table.getBoundingClientRect(), range=document.createRange();
            range.selectNodeContents(a);
            const left=Math.max(0,bounds.left+table.clientLeft),right=Math.min(innerWidth,bounds.left+table.clientLeft+table.clientWidth);
            const text=[...range.getClientRects()].filter(r=>r.width>0);
            return {text:a.textContent,href:a.getAttribute('href'),full:text.every(r=>r.left>=left-1&&r.right<=right+1),
                lines:text.length,tableClient:table.clientWidth,tableScroll:table.scrollWidth,
                wrap:getComputedStyle(a.closest('td')).overflowWrap};
        });
        if(item)focused.push(item);
    }
    assert.equal(focused.length,total);
    assert.equal(new Set(focused.map(r=>r.href)).size,total);
    return {total,full:focused.filter(r=>r.full).length,focused};
}
async function browserAudit(origin,base,root){
    const html=Object.keys(files(root)).filter(p=>p.endsWith('.html')).sort();
    const reading=[],scans=[],search=[],tables=[];
    for(const [width,colorScheme] of [[320,'light'],[1280,'dark']]){
        const viewport={width,height:850};
        const {ctx,outside}=await localContext(origin,{viewport,colorScheme,javaScriptEnabled:false});
        try{
            const page=await ctx.newPage();
            for(const file of html){
                const path=file==='404.html'?base+'missing-0444/':base+route(file);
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
            tables.push({width,...await tableFocus(page,origin,base)});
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
    return {reading,search,scans,tables};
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

// Read the actual request-time server's public output, not a filesystem imitation.
async function requestAudit(origin,base,root){
    let count=0,bytes=0,heads=0;
    for(const [file,expected] of Object.entries(files(root))){
        if(file.startsWith('.'))continue;
        const path=base+route(file);
        for(const method of ['GET','HEAD']){
            const response=await fetch(origin+path,{method}),body=Buffer.from(await response.arrayBuffer());
            assert.equal(response.status,file==='404.html'?404:200,path);
            assert.equal(response.headers.get('content-length'),String(expected.length),path);
            assert.deepEqual(body,method==='HEAD'?Buffer.alloc(0):expected,path);
            count++;bytes+=body.length;if(method==='HEAD')heads++;
        }
    }
    const missing=await fetch(origin+base+'not-found-0444/');
    assert.equal(missing.status,404);
    assert.deepEqual(Buffer.from(await missing.arrayBuffer()),readFileSync(join(root,'404.html')));
    const query=await fetch(origin+base+'_search/?q=sequenceResponse');
    assert.equal(query.status,200);
    assert.deepEqual(Buffer.from(await query.arrayBuffer()),readFileSync(join(root,'_search/index.html')));
    return {count,heads,bytes,missing:404,queryMatchesStatic:true};
}
async function serveAudit(variant,base,root){
    const before=hashes(join(site,'dist-docs'));
    const direct=await preview(cli[variant],base,origin=>requestAudit(origin,base,root),'serve');
    const packed=dirname(dirname(cli[variant])),consumer=dirname(dirname(packed));
    const publicEntry=createRequire(join(consumer,'package.json')).resolve('lume-docs');
    assert.equal(realpathSync(publicEntry),join(packed,'src/index.js'));
    const {serve}=await import(pathToFileURL(publicEntry));
    process.env.LUME_DOCS_BASE=base;delete process.env.LUME_DOCS_SITE_URL;
    const config=(await import(pathToFileURL(join(site,'lume.config.mjs')).href+'?prerender='+encodeURIComponent(base)+variant)).default;
    const selected=['/','/docs/api-streams/'];
    const handle=await serve(config,site,{port:0,prerender:selected});
    let prerendered;
    try{prerendered=await requestAudit(new URL(handle.url).origin,base,root);}
    finally{await handle.close();}
    assert.deepEqual(direct,prerendered);
    assert.deepEqual(hashes(join(site,'dist-docs')),before,'serve must not write static output');
    return {direct,prerendered,selected,staticUnchanged:true};
}
async function waitFor(fn,description,timeout=30000){
    const end=Date.now()+timeout;
    let error;
    while(Date.now()<end){try{const result=await fn();if(result)return result;}catch(e){error=e;}await new Promise(r=>setTimeout(r,100));}
    throw Error(description+(error?': '+error.message:''));
}
async function watchAudit(variant,base,root){
    // Never edit the repository's real generated source: use an isolated project copy.
    const dir=join(work,'watch-'+variant+'-'+(base==='/'?'root':'sub'));
    mkdirSync(dir,{recursive:true});
    for(const file of ['lume.config.mjs','theme.css','generated-content'])cpSync(join(site,file),join(dir,file),{recursive:true});
    const sock=freeSocket();await new Promise(r=>sock.listen(0,'127.0.0.1',r));
    const port=sock.address().port;await new Promise(r=>sock.close(r));
    const origin='http://127.0.0.1:'+port,path=base+'docs/api-elements/';
    const output=join(dir,'dist-docs'),source=join(dir,'generated-content/docs/api-elements.md'),original=readFileSync(source,'utf8');
    const child=spawn(process.execPath,[cli[variant],'preview',String(port),'--watch'],{cwd:dir,env:env(base),stdio:['ignore','pipe','pipe']});
    let log='';child.stdout.on('data',b=>log+=b);child.stderr.on('data',b=>log+=b);
    let context;
    const read=async()=>{const r=await fetch(origin+path);return {status:r.status,revision:r.headers.get('x-lume-preview-revision'),body:await r.text()};};
    try{
        await waitFor(()=>log.includes('Preview: '),'Watched preview did not start');
        const initial=await read();
        assert.equal(initial.status,200);assert.match(initial.revision,/^[0-9a-f]{64}$/);
        assert.match(initial.body,/data-lume-preview-refresh/);
        assert.deepEqual(hashes(output),hashes(root));
        const search=await fetch(origin+base+'_search/');
        assert.deepEqual(Buffer.from(await search.arrayBuffer()),readFileSync(join(root,'_search/index.html')));
        const local=await localContext(origin,{viewport:{width:320,height:850}});
        context=local.ctx;
        const page=await context.newPage(),errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        await page.goto(origin+path);
        // Deliberately malformed frontmatter fails the normal build.
        writeFileSync(source,'---\ntitle: [\n---\n'+original);
        await waitFor(()=>log.includes('Preview rebuild failed:'),'Watch did not report invalid source');
        assert.deepEqual(await read(),initial);
        assert.deepEqual(hashes(output),hashes(root));
        assert.equal(await page.locator('#search-controls').count(),0);
        const mark='Watch adoption marker 0444';
        writeFileSync(source,original+'\n\n'+mark+'.\n');
        await page.waitForFunction(mark=>document.body.innerText.includes(mark),mark,{timeout:30000});
        const changed=await read();
        assert.notEqual(changed.revision,initial.revision);assert(changed.body.includes(mark));
        assert(!readFileSync(join(output,'docs/api-elements/index.html'),'utf8').includes('data-lume-preview-refresh'));
        writeFileSync(source,original);
        await page.waitForFunction(mark=>!document.body.innerText.includes(mark),mark,{timeout:30000});
        const restored=await read();
        assert.notEqual(restored.revision,changed.revision);
        assert.deepEqual(hashes(output),hashes(root));
        assert.deepEqual(errors,[]);assert.deepEqual(local.outside,[]);
        return {initialStaticExact:true,invalidBuildReported:true,lastGoodExact:true,readingAutoReload:true,
            restoredStaticExact:true,searchUnmodified:true,refreshNotInStatic:true};
    }finally{
        await context?.close();
        if(child.exitCode===null){const exited=once(child,'exit');child.kill();await exited;}
    }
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
        const manifest=hashes(roots.old), nextManifest=hashes(roots.new);
        assert.deepEqual(hashes(roots.oldPacked),manifest);
        assert.deepEqual(hashes(roots.newPacked),nextManifest);
        assert.deepEqual(Object.keys(nextManifest),Object.keys(manifest));
        const changed=Object.keys(manifest).filter(file=>manifest[file]!==nextManifest[file]);
        assert.deepEqual(changed,['_lume/site.css']);
        assert.equal(hash(readFileSync(join(roots.new,'_lume/lume.global.js'))),browserVendor.sha256['lume.global.js']);
        assert.ok(!Object.hasOwn(manifest,'sitemap.xml'));
        for(const [file,bytes] of Object.entries(files(roots.old)))if(file.endsWith('.html'))assert.ok(!bytes.includes('rel="canonical"'));
        const m=receipt.mounts[name];
        m.manifest={old:manifest,new:nextManifest,changed};m.wholeSite={old:totals(roots.old),new:totals(roots.new)};
        const oldBrowser=m.browser.oldPacked,newBrowser=m.browser.newPacked;
        assert.deepEqual(oldBrowser.gallery,newBrowser.gallery);
        for(const key of ['reading','search'])assert.deepEqual(oldBrowser.audit[key],newBrowser.audit[key]);
        assert(newBrowser.audit.scans.every(row=>row.violations.length===0));
        for(let i=0;i<oldBrowser.audit.tables.length;i++){
            const before=oldBrowser.audit.tables[i],after=newBrowser.audit.tables[i];
            assert.deepEqual(before.focused.map(r=>r.href),after.focused.map(r=>r.href));
            assert(after.full>=before.full);
            if(before.width===320)assert(after.full>before.full,'Expected direct narrow table focus improvement');
        }
        m.transfers={};
        for(const variant of ['oldPacked','newPacked']){
            m.transfers[variant]=[];
            for(const encoding of ['identity','gzip','br'])m.transfers[variant].push(...await transfer(roots[variant],base,encoding));
        }
        for(let i=0;i<m.transfers.oldPacked.length;i++){
            const before=m.transfers.oldPacked[i],after=m.transfers.newPacked[i];
            assert.deepEqual(before.scripts,after.scripts);
            const strip=entry=>entry.assets.filter(a=>!a.path.endsWith('/_lume/site.css'));
            assert.deepEqual(strip(before),strip(after));
        }
        m.delivery={};m.watch={};m.inspect={};
        for(const variant of ['oldPacked','newPacked']){
            m.delivery[variant]=await serveAudit(variant,base,roots[variant]);
            m.watch[variant]=await watchAudit(variant,base,roots[variant]);
            const report=run(process.execPath,[cli[variant],'inspect','generated-content','--json'],site,env(base));
            m.inspect[variant]={sha256:hash(report),report:JSON.parse(report)};
        }
        assert.equal(m.inspect.oldPacked.sha256,m.inspect.newPacked.sha256);
                for(const command of ['check','build']){
            const samples={base,command,old:[],new:[]};
            for(let pair=0;pair<4;pair++)for(const variant of pair%2?['new','old']:['old','new'])samples[variant].push(await sample(cli[variant],base,command));
            receipt.timings.push(samples);
        }
    }
    console.log(JSON.stringify(receipt,null,2));
}finally{await browser.close();rmSync(work,{recursive:true,force:true});}
