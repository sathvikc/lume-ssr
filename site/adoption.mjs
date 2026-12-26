// Local adoption proof. Only disposable checkouts and exact generator CLIs.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve, dirname, relative, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
import { auditExtras } from './adoption-checks.mjs';

const [baselineArg,oldArg,newArg,packedArg,playwrightArg,chromeArg,axeArg]=process.argv.slice(2);
assert.ok(axeArg,'Usage: node site/adoption.mjs BASELINE_REPO OLD_CLI NEW_CLI PACKED_NEW_CLI PLAYWRIGHT_MODULE CHROME AXE_JS');
const current=dirname(dirname(fileURLToPath(import.meta.url))),baseline=resolve(baselineArg);
const cli={old:resolve(oldArg),new:resolve(newArg),packed:resolve(packedArg)};
const {chromium}=await import(pathToFileURL(resolve(playwrightArg)).href);
const chrome=resolve(chromeArg),axePath=resolve(axeArg);
const work=mkdtempSync(join(tmpdir(),'ssr-docs-adoption-'));
const bases=[{name:'root',base:'/'},{name:'sub',base:'/lume-ssr/'}];
const hash=b=>createHash('sha256').update(b).digest('hex');
const text=p=>readFileSync(p,'utf8');
const env=(base,siteUrl)=>{const e={...process.env,LUME_DOCS_BASE:base};delete e.LUME_DOCS_SITE_URL;if(siteUrl)e.LUME_DOCS_SITE_URL=siteUrl;return e;};
const run=(cmd,args,cwd,e=process.env)=>execFileSync(cmd,args,{cwd,env:e,encoding:'utf8'}).trim();
const site=repo=>resolve(repo,'site');
const readFiles=root=>Object.fromEntries((function walk(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):[join(dir,e.name)]);})(root).map(p=>[relative(root,p).replaceAll('\\','/'),p]));
const binary=p=>/\.(png|jpg|jpeg|webp|gif|ico)$/i.test(p);
function encode(bytes,path,encoding){
    if(binary(path)||encoding==='identity')return bytes;
    return encoding==='gzip'?gzipSync(bytes,{level:6}):brotliCompressSync(bytes,{params:{[constants.BROTLI_PARAM_QUALITY]:4}});
}
const measures=files=>Object.fromEntries(['identity','gzip','br'].map(e=>[e,Object.entries(files).reduce((n,[p,file])=>n+encode(readFileSync(file),p,e).length,0)]));
const manifest=root=>Object.fromEntries(Object.entries(readFiles(root)).map(([p,f])=>[p,hash(readFileSync(f))]));
const diff=(a,b)=>{const x=manifest(a),y=manifest(b);return {oldFiles:Object.keys(x).length,newFiles:Object.keys(y).length,
    removed:Object.keys(x).filter(p=>!(p in y)).sort(),added:Object.keys(y).filter(p=>!(p in x)).sort(),changed:Object.keys(x).filter(p=>p in y&&x[p]!==y[p]).sort()};};
const route=p=>p==='index.html'?'':p.endsWith('/index.html')?p.slice(0,-10):p;
const htmlPaths=root=>Object.keys(readFiles(root)).filter(p=>p.endsWith('.html')).sort();
function build(repo,tool,base,siteUrl,checkAll=false){
    const cwd=site(repo),e=env(base,siteUrl);
    const check=run(process.execPath,[tool,'check',...(checkAll?['--all-links']:[])],cwd,e);
    const result=run(process.execPath,[tool,'build'],cwd,e);
    return {check,build:result};
}
function snapshot(repo,name){
    const target=join(work,name);cpSync(join(site(repo),'dist-docs'),target,{recursive:true});return target;
}
const out={},builds=[],previews=[];
const browser=await chromium.launch({executablePath:chrome,args:['--no-sandbox']});
try{
    for(const repo of [baseline,current])run(process.execPath,['site/prepare.mjs'],repo);
    for(const b of bases){
        for(const [variant,repo,tool,all] of [['old',baseline,cli.old,false],['pure',baseline,cli.new,true],['new',current,cli.new,true],['packed',current,cli.packed,true]]){
            builds.push({base:b.base,variant,...build(repo,tool,b.base,undefined,all)});
            out[variant+'-'+b.name]=snapshot(repo,variant+'-'+b.name);
            if(variant==='old'||variant==='new'||variant==='packed'){
                previews.push({base:b.base,variant,receipt:run('python3',['verify.py',b.base,tool],site(repo))});
            }
        }
        assert.deepEqual(manifest(out['new-'+b.name]),manifest(out['packed-'+b.name]));
        for(const [variant,repo,tool] of [['old',baseline,cli.old],['new',current,cli.new]]){
            build(repo,tool,b.base,'https://example.test'+b.base,variant==='new');
            out[variant+'-canonical-'+b.name]=snapshot(repo,variant+'-canonical-'+b.name);
        }
    }
    const outputs={};
    for(const b of bases){
        const old=out['old-'+b.name],pure=out['pure-'+b.name],candidate=out['new-'+b.name];
        const generator=diff(old,pure),edits=diff(pure,candidate),final=diff(old,candidate);
        assert.deepEqual(generator.removed,[]);assert.deepEqual(edits.removed,[]);
        assert.deepEqual(htmlPaths(old),htmlPaths(candidate));
        for(const p of Object.keys(readFiles(old)).filter(p=>p.endsWith('.png')))assert.equal(manifest(old)[p],manifest(candidate)[p]);
        const canonical={};
        for(const v of ['old','new']){
            const normal=out[v+'-'+b.name],configured=out[v+'-canonical-'+b.name];
            assert.ok(!existsSync(join(normal,'sitemap.xml')));
            assert.ok(htmlPaths(normal).every(p=>!text(join(normal,p)).includes('rel="canonical"')));
            const locs=[...text(join(configured,'sitemap.xml')).matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]).sort();
            const urls=htmlPaths(configured).flatMap(p=>[...text(join(configured,p)).matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(m=>m[1])).sort();
            assert.equal(urls.length,15);assert.deepEqual(urls,locs);assert.ok(urls.every(u=>u.startsWith('https://example.test'+b.base)));
            canonical[v]={urls};
        }
        assert.deepEqual(canonical.old,canonical.new);
        outputs[b.name]={generator,siteEdits:edits,final,wholeSite:{old:measures(readFiles(old)),new:measures(readFiles(candidate))},canonical,packedExact:true};
    }

    async function serve(root,base,encoding='identity'){
        const requests=[];
        const server=createServer((req,res)=>{
            const path=new URL(req.url,'http://127.0.0.1').pathname;
            if(!path.startsWith(base)){res.writeHead(404).end();return;}
            const local=path.slice(base.length),rel=local.endsWith('/')||!local?local+'index.html':local;
            let file=resolve(root,rel),status=200;
            if(!file.startsWith(root+'/')){res.writeHead(404).end();return;}
            if(!existsSync(file)){file=join(root,'404.html');status=404;}
            const raw=readFileSync(file),body=encode(raw,file,encoding);
            const type={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
                '.png':'image/png','.json':'application/json','.txt':'text/plain'}[extname(file)]??'application/octet-stream';
            requests.push({path,status,decoded:raw.length,encoded:body.length});
            res.writeHead(status,{'content-type':type,'content-length':body.length,'cache-control':'public, max-age=3600',
                ...(binary(file)||encoding==='identity'?{}:{'content-encoding':encoding}),vary:'Accept-Encoding'});
            res.end(req.method==='HEAD'?'':body);
        });server.listen(0,'127.0.0.1');await once(server,'listening');
        return {origin:'http://127.0.0.1:'+server.address().port,requests,close:()=>new Promise(r=>{server.close(r);server.closeAllConnections();})};
    }
    const scans=[],dom={},functional=[],transfer=[],allPinned=new Set(),sourceLinks=new Set();
    for(const b of bases){
        for(const v of ['old','new']){
            const root=out[v+'-'+b.name],server=await serve(root,b.base);
            try{
                // Every actual page at both mobile/light and desktop/dark.
                const pageDom={};
                for(const [width,color] of [[320,'light'],[1280,'dark']]){
                    const context=await browser.newContext({viewport:{width,height:850},colorScheme:color,bypassCSP:true});
                    try{
                        const page=await context.newPage();
                        for(const p of htmlPaths(root)){
                            await page.goto(server.origin+b.base+route(p),{waitUntil:'load'});
                            const state=await page.evaluate(()=>({
                                ids:[...document.querySelectorAll('[id]')].map(n=>n.id),
                                scripts:[...document.scripts].map(s=>s.getAttribute('src')),
                                language:document.documentElement.lang,dir:document.documentElement.dir,
                                overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),
                                source:[...document.querySelectorAll('a')].filter(a=>a.textContent==='View page source').map(a=>a.href),
                                external:[...document.querySelectorAll('a[href]')].map(a=>a.href).filter(h=>h.includes('github.com/sathvikc/lume-ssr/blob/76137e05f03a442d5ae109c05f99b4aa2dd9b5cc/')),
                                images:[...document.images].map(i=>({src:i.getAttribute('src'),alt:i.alt,loaded:i.complete&&i.naturalWidth>0}))
                            }));
                            assert.equal(new Set(state.ids).size,state.ids.length);
                            assert.equal(state.language,'en');
                            assert.equal(state.overflow,0,p+' '+v+' '+width);
                            if(p!=='_search/index.html')assert.deepEqual(state.scripts,[]);
                            if(p==='examples/index.html')assert.ok(state.images.length&&state.images.every(i=>i.alt&&i.loaded));
                            if(width===320){pageDom[p]={ids:state.ids.sort(),scripts:state.scripts,source:state.source,images:state.images};for(const h of state.external)allPinned.add(h);for(const h of state.source)sourceLinks.add(h);}
                            await page.addScriptTag({path:axePath});
                            const axe=await page.evaluate(async()=>{
                                const r=await globalThis.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
                                const format=x=>x.map(a=>({id:a.id,nodes:a.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}));
                                return {violations:format(r.violations),incomplete:format(r.incomplete),passes:r.passes.length};
                            });
                            scans.push({base:b.base,variant:v,route:route(p),width,color,...axe});
                        }
                    }finally{await context.close();}
                }
                dom[v+'-'+b.name]=pageDom;
                // Actual JS-on search, native keyboard, link/back lifecycle.
                const context=await browser.newContext({viewport:{width:320,height:850}});
                try{
                    const page=await context.newPage(),errors=[],outside=[];
                    page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(['warning','error'].includes(m.type()))errors.push(m.text());});
                    page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(server.origin+'/'))outside.push(r.url());});
                    await page.addInitScript(()=>{window.studyPageshow=[];addEventListener('pageshow',e=>window.studyPageshow.push(e.persisted));});
                    const url=server.origin+b.base+'_search/';
                    await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#search-controls').hidden);
                    await page.evaluate(()=>{
                        const list=document.querySelector('#search-results');window.studyRows=[...list.children];window.studyMutations=[];
                        const observer=new MutationObserver(rows=>window.studyMutations.push(...rows));
                        observer.observe(list,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
                    });
                    const trace=[];
                    const snap=async name=>trace.push({name,...await page.evaluate(()=>{
                        const rows=[...document.querySelector('#search-results').children],r=window.studyMutations.splice(0);
                        return {query:document.querySelector('#search-query').value,status:document.querySelector('#search-status').textContent,
                            sameNodes:rows.length===window.studyRows.length&&rows.every(n=>window.studyRows.includes(n)),
                            visible:rows.filter(n=>!n.hidden).map(n=>n.querySelector('a').getAttribute('href')),
                            ordered:rows.map(n=>[n.querySelector('a').getAttribute('href'),n.hidden]),
                            childAdds:r.reduce((s,m)=>s+m.addedNodes.length,0),childRemoves:r.reduce((s,m)=>s+m.removedNodes.length,0)};
                    })});
                    await snap('initial');
                    for(const q of ['renderToString','sequenceResponse','Suspense','cookie','zzzz-no-such-result','SEQUENCERESPONSE ']){
                        await page.locator('#search-query').fill(q);await page.evaluate(()=>Promise.resolve());await snap(q);
                    }
                    await page.locator('#search-clear').click();await snap('clear');
                    assert.equal(trace.find(x=>x.name==='zzzz-no-such-result').visible.length,0);
                    for(const x of trace.filter(x=>!x.name.startsWith('zzzz')))assert.ok(x.visible.length>0,x.name);
                    assert.ok(trace.every(x=>x.sameNodes));assert.equal(trace[0].visible.length,trace.at(-1).visible.length);
                    await page.locator('#search-query').fill('sequenceResponse');await page.evaluate(()=>Promise.resolve());
                    await snap('before keyboard result');
                    const first=page.locator('#search-results li:not([hidden]) a').first();
                    await first.press('Enter');await page.waitForLoadState('load');assert.notEqual(page.url(),url);
                    await page.goBack();await page.waitForFunction(()=>!document.querySelector('#search-controls')?.hidden);
                    if(v==='new')await page.waitForFunction(()=>document.querySelector('#search-query').value==='sequenceResponse');
                    const back=await page.evaluate(()=>({query:document.querySelector('#search-query').value,status:document.querySelector('#search-status').textContent,
                        visible:[...document.querySelectorAll('#search-results li:not([hidden]) a')].map(a=>a.getAttribute('href')),pageshow:window.studyPageshow}));
                    if(v==='new'){assert.deepEqual(back.visible,trace.at(-1).visible);assert.equal(back.status,trace.at(-1).status);}
                    assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
                    functional.push({base:b.base,variant:v,trace:trace.map(x=>({name:x.name,query:x.query,status:x.status,sameNodes:x.sameNodes,
                        visible:x.visible.length,first:x.visible[0]??null,orderSha256:hash(JSON.stringify(x.ordered)),visibleSha256:hash(JSON.stringify(x.visible)),childAdds:x.childAdds,childRemoves:x.childRemoves})),
                        back:{query:back.query,status:back.status,visible:back.visible.length,visibleSha256:hash(JSON.stringify(back.visible)),pageshow:back.pageshow}});
                    // Separate expected violation: CSP must stop connect before server.
                    const start=server.requests.length;
                    const blocked=await page.evaluate(async origin=>{try{await fetch(origin+'/forbidden-by-csp');return false;}catch{return true;}},server.origin);
                    assert.equal(blocked,true);assert.ok(!server.requests.slice(start).some(r=>r.path.includes('forbidden-by-csp')));
                }finally{await context.close();}
                const disabled=await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:850}});
                try{
                    const page=await disabled.newPage();await page.goto(server.origin+b.base+'_search/');
                    const rows=await page.locator('#search-results li').count(),visible=await page.locator('#search-results li:not([hidden])').count();
                    assert.equal(rows,visible);assert.equal(await page.locator('#search-controls').isVisible(),false);
                    await page.locator('#search-results li a').first().press('Enter');await page.waitForLoadState('load');
                    assert.ok(!page.url().endsWith('_search/'));
                    await page.goto(server.origin+b.base);
                    await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('href')),'#content');
                    await page.keyboard.press('Enter');assert.ok(page.url().endsWith('#content'));
                    await page.locator('header a[href$="/quickstart/"]').press('Enter');await page.waitForLoadState('load');
                    assert.ok(page.url().endsWith('/quickstart/'));
                    const summary=page.locator('summary').first();
                    if(await summary.isVisible()){
                        const before=await summary.evaluate(n=>n.parentElement.open);
                        await summary.press('Enter');assert.equal(await summary.evaluate(n=>n.parentElement.open),!before);
                    }
                    functional.at(-1).jsOff={rows,visible,controlsHidden:true,keyboardSkipAndNav:true};
                }finally{await disabled.close();}
            }finally{await server.close();}
            // Actual controlled transfer, each route starts with empty cache.
            for(const encoding of ['identity','gzip','br']){
                const compressed=await serve(root,b.base,encoding);
                try{
                    for(const path of ['','examples/','_search/']){
                        const context=await browser.newContext({viewport:{width:375,height:812}});
                        try{
                            const page=await context.newPage(),start=compressed.requests.length;
                            const url=compressed.origin+b.base+path;
                            await page.goto(url,{waitUntil:'load'});
                            const timing=await page.evaluate(()=>{
                                const n=performance.getEntriesByType('navigation')[0];
                                return {nav:{encoded:n.encodedBodySize,decoded:n.decodedBodySize,transfer:n.transferSize,loadMs:n.loadEventEnd},
                                    resources:performance.getEntriesByType('resource').map(r=>({path:new URL(r.name).pathname,encoded:r.encodedBodySize,decoded:r.decodedBodySize,transfer:r.transferSize}))};
                            });
                            const cold=compressed.requests.slice(start);assert.ok(cold.every(r=>r.status===200));
                            assert.equal(timing.nav.encoded,cold.find(r=>r.path===b.base+path).encoded);
                            for(const r of timing.resources)assert.equal(r.encoded,cold.find(x=>x.path===r.path).encoded);
                            if(path!=='_search/')assert.ok(!cold.some(r=>r.path.endsWith('.js')));
                            const pos=compressed.requests.length;await page.goto('about:blank');await page.goto(url,{waitUntil:'load'});
                            const warm=compressed.requests.slice(pos);
                            transfer.push({base:b.base,variant:v,route:path||'/',encoding,coldBytes:cold.reduce((n,r)=>n+r.encoded,0),
                                warmBytes:warm.reduce((n,r)=>n+r.encoded,0),cold,warm,timing});
                        }finally{await context.close();}
                    }
                }finally{await compressed.close();}
            }
        }
        const old=dom['old-'+b.name],candidate=dom['new-'+b.name];
        for(const p of Object.keys(old))assert.ok(old[p].ids.every(id=>candidate[p].ids.includes(id)),p+' lost prior ID');
        const [a,c]=['old','new'].map(v=>functional.find(x=>x.variant===v&&x.base===b.base));
        assert.deepEqual(a.trace.map(x=>[x.name,x.status,x.visibleSha256,x.orderSha256]),c.trace.map(x=>[x.name,x.status,x.visibleSha256,x.orderSha256]));
    }
    // Verify each mapped external reference and GitHub heading using the
    // actual pinned content; local links were checked by verify.py.
    const config=(await import(pathToFileURL(join(current,'site/lume.config.mjs')).href)).default;
    const reference=config.githubSource.commit,baseRef='22de1abe3a34cd544fa9e8238c6bc9c2bb13d72c';
    const files=config.githubSource.externalFiles;
    for(const p of files)assert.ok(execFileSync('git',['show',reference+':'+p],{cwd:current}).equals(execFileSync('git',['show',baseRef+':'+p],{cwd:current})));
    const generatorRoot=resolve(dirname(cli.new),'..'),modules=join(generatorRoot,'node_modules');
    const {unified}=await import(pathToFileURL(join(modules,'unified/index.js')).href);
    const {default:remarkParse}=await import(pathToFileURL(join(modules,'remark-parse/index.js')).href);
    const {toString}=await import(pathToFileURL(join(modules,'mdast-util-to-string/index.js')).href);
    const {default:Slugger}=await import(pathToFileURL(join(modules,'github-slugger/index.js')).href);
    const checkedAnchors=[];
    for(const href of allPinned){
        const u=new URL(href),p=decodeURIComponent(u.pathname.split('/blob/'+reference+'/')[1]);
        assert.ok(files.includes(p),p);
        if(u.hash){
            const tree=unified().use(remarkParse).parse(run('git',['show',reference+':'+p],current)),slugger=new Slugger(),ids=[];
            const visit=n=>{if(n.type==='heading')ids.push(slugger.slug(toString(n)));for(const c of n.children??[])visit(c);};visit(tree);
            assert.ok(ids.includes(decodeURIComponent(u.hash.slice(1))),href);
            checkedAnchors.push(href);
        }
    }
    for(const href of sourceLinks){
        const p=decodeURIComponent(new URL(href).pathname.split('/blob/evolution/standalone-ssr/')[1]);
        assert.ok(existsSync(join(current,p)),href);
    }

    const extras=await auditExtras(browser,bases.flatMap(b=>['old','new'].map(variant=>({base:b.base,variant,root:out[variant+'-'+b.name]}))),serve);
    const ssrVendor=JSON.parse(text(join(generatorRoot,'vendor/ssr/provenance.json')));
    assert.equal(ssrVendor.commit,baseRef);
    for(const [p,sha] of Object.entries(ssrVendor.sha256)){
        assert.equal(hash(readFileSync(join(generatorRoot,'vendor/ssr',p))),sha);
        assert.equal(hash(readFileSync(join(current,p))),sha);
    }
    const lumeVendor=JSON.parse(text(join(generatorRoot,'vendor/lume-js/provenance.json')));
    for(const b of bases)assert.equal(hash(readFileSync(join(out['new-'+b.name],'_lume/lume.global.js'))),lumeVendor.sha256['lume.global.js']);

    // Same original site input for generator build cost. Sample direct
    // process RSS on Linux; this is not exact peak allocation.
    const performance=[];
    const rss=pid=>{try{return Number(text('/proc/'+pid+'/status').match(/^VmRSS:\s+(\d+)/m)?.[1]??0);}catch{return 0;}};
    async function timed(tool,command,base,round,variant){
        const start=performanceNow(),child=spawn(process.execPath,[tool,command],{cwd:site(baseline),env:env(base),stdio:['ignore','pipe','pipe']});
        let peak=0,output='';child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);
        const timer=setInterval(()=>peak=Math.max(peak,rss(child.pid)),10);
        const [code]=await once(child,'exit');clearInterval(timer);assert.equal(code,0,output);
        return {base,round,variant,command,elapsedMs:performanceNow()-start,sampledPeakRssKiB:peak};
    }
    function performanceNow(){return Number(process.hrtime.bigint())/1e6;}
    for(const b of bases)for(const command of ['check','build'])for(let round=0;round<4;round++){
        for(const v of round%2?['new','old']:['old','new'])performance.push(await timed(cli[v],command,b.base,round,v));
    }
    const startup=[];
    for(const b of bases)for(let round=0;round<3;round++)for(const v of round%2?['new','old']:['old','new']){
        const backup=join(site(baseline),'dist-docs');rmSync(backup,{recursive:true,force:true});cpSync(out[(v==='new'?'pure':'old')+'-'+b.name],backup,{recursive:true});
        const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(r=>probe.close(r));
        const start=performanceNow(),child=spawn(process.execPath,[cli[v],'preview',String(port)],{cwd:site(baseline),env:env(b.base),stdio:'ignore'});
        let ready=false;
        try{
            for(let n=0;n<150;n++){try{const r=await fetch('http://127.0.0.1:'+port+b.base,{signal:AbortSignal.timeout(150)});if(r.ok){await r.arrayBuffer();ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,15));}
            assert.ok(ready);
            startup.push({base:b.base,round,variant:v,readyMs:performanceNow()-start,rssAtReadyKiB:rss(child.pid)});
        }finally{child.kill('SIGTERM');await once(child,'exit');}
    }
    console.log(JSON.stringify({node:process.version,browser:browser.version(),builds,previews,outputs,dom,external:{reference,files:files.length,links:allPinned.size,checkedAnchors:checkedAnchors.sort(),sourceLinks:sourceLinks.size},
        functional,transfer,scans,extras,provenance:{ssr:ssrVendor,lume:lumeVendor},performance,startup},null,2));
}finally{await browser.close();rmSync(work,{recursive:true,force:true});}
