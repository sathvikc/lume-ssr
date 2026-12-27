// Actual pinned CLI preview, with page scripts disabled.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import config from './lume.config.mjs';

const [cli, base, playwright, executable, captureDir] = process.argv.slice(2);
if (!executable) throw Error('Usage: verify-gallery.mjs cli base playwright chromium [capture-directory]');
const socket = createServer();
await new Promise(resolve => socket.listen(0,'127.0.0.1',resolve));
const port = socket.address().port;
await new Promise(resolve => socket.close(resolve));
const origin = 'http://127.0.0.1:' + port;
const server = spawn(process.execPath,[resolve(cli),'preview',String(port)],{
    cwd:new URL('.',import.meta.url),env:{...process.env,LUME_DOCS_BASE:base},stdio:'ignore'
});
let browser;
try {
    let ready = false;
    for (let i=0;i<100;i++) {
        try { if ((await fetch(origin+base)).ok) { ready=true; break; } } catch {}
        if (server.exitCode!==null) break;
        await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.ok(ready,'Preview did not start');
    const {chromium}=await import(pathToFileURL(resolve(playwright)));
    browser=await chromium.launch({executablePath:resolve(executable),chromiumSandbox:true});
    const result={base,browser:browser.version(),sourceCommit:config.githubSource.commit,contexts:[]};
    for(const viewport of [{width:390,height:844},{width:1280,height:720}]){
        const context=await browser.newContext({viewport,javaScriptEnabled:false,deviceScaleFactor:1});
        const requested=[];
        await context.route('**/*',route=>{
            const url=new URL(route.request().url());
            if(url.origin!==origin) return route.abort();
            if(url.pathname.includes('/screenshots/')) requested.push(url.pathname);
            return route.continue();
        });
        const page=await context.newPage();
        const route=base+'examples/';
        assert.equal((await page.goto(origin+route)).status(),200);
        const image=page.locator('img[src*="/screenshots/"]');
        await image.waitFor();
        assert.equal(await image.count(),1);
        await page.waitForFunction(()=>Array.from(document.images).every(img=>img.complete));
        const hero=await image.evaluate(img=>({src:new URL(img.src).pathname,alt:img.alt,width:img.naturalWidth,height:img.naturalHeight}));
        assert.deepEqual(hero,{src:base+'screenshots/dialog-review-open.png',
            alt:'Native confirmation dialog with edited quantity, delivery and request note',width:390,height:600});
        assert.equal(await page.locator('script').count(),0);
        const fits=await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth);
        assert.equal(fits,true);
        assert.deepEqual(requested,[hero.src]);
        const guides=[];
        for(const name of ['dialog-review','srcdoc-report']){
            const href='https://github.com/sathvikc/lume-ssr/blob/'+config.githubSource.commit+'/examples/'+name+'/README.md';
            assert.equal(await page.locator('a[href="'+href+'"]').count(),1);
            guides.push(href);
        }
        if(captureDir){
            await mkdir(captureDir,{recursive:true});
            await page.screenshot({path:join(captureDir,'gallery-'+(base==='/'?'root':'subpath')+'-'+viewport.width+'.png')});
        }
        const opened=[];
        for(const [file,width,height] of [['dialog-review-receipt.png',390,380],['srcdoc-report.png',680,350]]){
            const path=base+'screenshots/'+file;
            await page.locator('a[href="'+path+'"]').focus();
            await Promise.all([page.waitForURL(origin+path),page.keyboard.press('Enter')]);
            await page.locator('img').waitFor();
            await page.waitForFunction(()=>document.querySelector('img').complete);
            const actual=await page.locator('img').evaluate(img=>[img.naturalWidth,img.naturalHeight]);
            assert.deepEqual(actual,[width,height]);
            opened.push({path,width,height});
            await page.goBack();
            await page.locator('img[src*="/screenshots/"]').waitFor();
        }
        result.contexts.push({viewport,javaScriptEnabled:false,hero,initialImageRequests:[hero.src],scripts:0,fitsViewport:fits,guides,opened});
        await context.close();
    }
    console.log(JSON.stringify(result,null,2));
} finally {
    await browser?.close();
    if(server.exitCode===null){
        const closed=new Promise(resolve=>server.once('exit',resolve));
        server.kill();
        await closed;
    }
}
