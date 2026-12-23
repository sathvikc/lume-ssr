import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { chromium, firefox } from 'playwright';
import { itemAt } from './fixture.mjs';
import { shell, tail } from './report.mjs';
import { startReportServer } from './server.mjs';
import { jarHttp } from './peer.mjs';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate) {
    const start=performance.now();
    while(!predicate()){
        if(performance.now()-start>4000)throw Error('Timed out waiting for HTTP cursor');
        await sleep(10);
    }
}
const server=await startReportServer({extra:{jar:jarHttp}});
const origin=server.origin;
const modes=['buffered','ordered','jar'];
const result={http:{},browsers:{}};

async function readResponse(url) {
    const response=await fetch(url);
    const reader=response.body.getReader();
    const decoder=new TextDecoder();
    let text='',failed=false,chunks=0;
    try {
        while(true){
            const item=await reader.read();
            if(item.done)break;
            ++chunks;
            text+=decoder.decode(item.value,{stream:true});
        }
        text+=decoder.decode();
    }catch{failed=true;}
    finally{reader.releaseLock();}
    return {status:response.status,text,failed,chunks};
}

async function httpChecks(){
    const before=server.runs.length;
    assert.equal((await fetch(origin+'/?before=1')).status,503);
    assert.equal((await fetch(origin+'/?count=50001')).status,400);
    const head=await fetch(origin+'/?mode=ordered',{method:'HEAD'});
    assert.equal(head.status,200);assert.equal(await head.text(),'');
    assert.equal(server.runs.length,before);
    const digests=[];
    const observations=[];
    for(const mode of modes){
        const url=origin+'/?mode='+mode+'&count=3&delay=120';
        const start=performance.now();
        const response=await fetch(url);
        const headersMs=performance.now()-start;
        assert.equal(response.status,200);
        assert.match(response.headers.get('content-security-policy'),/script-src 'none'/);
        assert.equal(response.headers.get('cache-control'),'no-store');
        const reader=response.body.getReader();
        const decoder=new TextDecoder();
        const first=await reader.read();
        const firstMs=performance.now()-start;
        let text=decoder.decode(first.value,{stream:true});
        const shellOnlyFirst=!text.includes('data-row=')&&!text.includes('report-complete');
        if(mode==='buffered')assert.equal(server.runs.at(-1).stats.yielded,3);
        else assert.ok(shellOnlyFirst,'expected the first HTTP chunk before delayed rows');
        while(true){
            const item=await reader.read();
            if(item.done)break;
            text+=decoder.decode(item.value,{stream:true});
        }
        text+=decoder.decode();
        assert.ok(text.startsWith(shell));assert.ok(text.endsWith(tail));
        assert.doesNotMatch(text,/<img|<script|data-lume-boundary/);
        digests.push(createHash('sha256').update(text).digest('hex'));
        observations.push({mode,headersMs,firstMs,completeMs:performance.now()-start,shellOnlyFirst,
            bytes:Buffer.byteLength(text),sha256:digests.at(-1)});
    }
    assert.equal(new Set(digests).size,1);
    const bufferedError=await readResponse(origin+'/?mode=buffered&count=3&delay=30&failAt=2');
    assert.equal(bufferedError.status,500);assert.equal(bufferedError.failed,false);
    assert.doesNotMatch(bufferedError.text,/Inventory report|report-complete/);
    const partialErrors=[];
    for(const mode of ['ordered','jar']){
        const failed=await readResponse(origin+'/?mode='+mode+'&count=3&delay=120&failAt=2');
        assert.equal(failed.status,200);assert.equal(failed.failed,true);
        assert.match(failed.text,/data-row="1"/);assert.doesNotMatch(failed.text,/report-complete/);
        partialErrors.push({mode,status:failed.status,bodyErrored:failed.failed,partialBytes:Buffer.byteLength(failed.text),completeMarker:false});
    }

    const cancellations=[];
    const startBuffered=server.runs.length;
    const abort=new AbortController();
    const buffered=fetch(origin+'/?mode=buffered&count=16&delay=650',{signal:abort.signal});
    const rejected=assert.rejects(buffered);
    await until(()=>server.runs.length>startBuffered&&server.runs.at(-1).stats.requested===1);
    const b=server.runs.at(-1);
    abort.abort();
    await rejected;await until(()=>b.stats.released===1);
    assert.equal(b.disconnected,true);assert.equal(b.stats.aborted,1);
    cancellations.push({mode:'buffered',disconnected:b.disconnected,stats:{...b.stats}});
    for(const mode of ['ordered','jar']){
        const response=await fetch(origin+'/?mode='+mode+'&count=16&delay=650');
        const run=server.runs.at(-1);
        const reader=response.body.getReader();
        await reader.read();
        await until(()=>run.stats.requested===1);
        await reader.cancel();
        await until(()=>run.stats.released===1);
        assert.equal(run.disconnected,true);assert.equal(run.stats.aborted,1);
        assert.equal(run.stats.yielded,0);
        cancellations.push({mode,disconnected:run.disconnected,stats:{...run.stats}});
    }
    return {preflightAndHead:true,observations,bufferedError:{status:500,beforeReport:true},partialErrors,cancellations};
}

async function browserChecks(browser){
    const modesResult={};
    for(const mode of modes){
        const context=await browser.newContext({javaScriptEnabled:false});
        const page=await context.newPage();
        try{
            const start=performance.now();
            const response=await page.goto(origin+'/?mode='+mode+'&count=4&delay=220',{waitUntil:'commit'});
            assert.equal(response.status(),200);
            assert.match(response.headers()['content-security-policy'],/script-src 'none'/);
            await page.locator('table>thead').waitFor({state:'attached'});
            const shellObservedMs=performance.now()-start;
            const early={rows:await page.locator('table>tbody>tr').count(),
                producerYielded:server.runs.at(-1).stats.yielded,
                completeMarker:await page.locator('#report-complete').count()===1};
            await page.waitForLoadState('load');
            const rows=page.locator('table>tbody>tr');
            assert.equal(await rows.count(),4);
            for(let i=0;i<4;i++){
                const item=itemAt(i+1),row=rows.nth(i);
                assert.equal(await row.getAttribute('data-row'),String(item.id));
                assert.equal(await row.locator('th').getAttribute('scope'),'row');
                assert.deepEqual(await row.locator('td').allTextContents(),[item.name,String(item.available)]);
            }
            assert.equal(await page.locator('#report-complete').count(),1);
            assert.equal(await page.locator('script,img,template,div[data-lume-boundary]').count(),0);
            assert.equal(await page.locator('table>caption').textContent(),'Workshop supplies');
            modesResult[mode]={shellObservedMs,early,completeMs:performance.now()-start,rows:4,validTable:true};
        }finally{await context.close();}
    }
    const context=await browser.newContext({javaScriptEnabled:false});
    try{
        const page=await context.newPage();
        await page.goto(origin+'/?mode=ordered&count=16&delay=500',{waitUntil:'commit'});
        const run=server.runs.at(-1);
        await until(()=>run.stats.requested>=1);
        await page.close();
        await until(()=>run.stats.released===1);
        assert.equal(run.disconnected,true);
        assert.equal(run.stats.aborted,1);
        const disconnect={disconnected:run.disconnected,stats:{...run.stats}};
        return {version:browser.version(),modes:modesResult,tabClose:disconnect};
    }finally{await context.close();}
}

try {
    result.http=await httpChecks();
    console.log('PASS real HTTP: byte identity, shell-first, preflight, errors and disconnects');
    for(const engine of (process.env.REPORT_BROWSERS==='none'?[]:(process.env.REPORT_BROWSERS||'chromium,firefox').split(','))){
        const executablePath=engine==='chromium'?process.env.REPORT_CHROMIUM_PATH:undefined;
        const browser=await (engine==='chromium'?chromium:firefox).launch({headless:true,
            ...(executablePath?{executablePath,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']}: {})});
        try{
            result.browsers[engine]=await browserChecks(browser);
            console.log('PASS',engine,browser.version(),'three script-free table modes and tab close');
        }finally{await browser.close();}
    }
    await writeFile('http-browser.json',JSON.stringify(result,null,2)+'\n');
}finally{await server.close();}

