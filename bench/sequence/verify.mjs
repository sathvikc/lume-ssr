import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { sequenceReport } from './report.mjs';

const [baselineRoot,candidateRoot,toolsRoot,chrome] = process.argv.slice(2);
if (![baselineRoot,candidateRoot,toolsRoot,chrome].every(Boolean)) throw Error('Pass absolute baseline, candidate, browser tools and Chrome paths');
const installed = (root,file) => import(pathToFileURL(join(root,'node_modules/lume-ssr',file)));
const baseline = await installed(baselineRoot,'src/index.js');
const api = await installed(candidateRoot,'src/index.js');
const old = await installed(baselineRoot,'examples/ordered-report/report.mjs');
const report = await installed(candidateRoot,'examples/ordered-report/report.mjs');
const {createCursor,itemAt} = await installed(candidateRoot,'examples/ordered-report/fixture.mjs');
const {startReportServer} = await installed(candidateRoot,'examples/ordered-report/server.mjs');
const {parse} = await import(pathToFileURL(join(toolsRoot,'node_modules/parse5/dist/index.js')));
const {chromium} = await import(pathToFileURL(join(toolsRoot,'node_modules/playwright/index.mjs')));
const hash = value => createHash('sha256').update(value).digest('hex');
const evidence = {node:process.version,outputs:[]};
const nodes = root => [root,...(root.childNodes??[]).flatMap(nodes)];
const text = node => nodes(node).filter(n=>n.nodeName==='#text').map(n=>n.value).join('');
for (const count of [0,1,4,50000]) {
    const sample = createCursor({count});
    const html = await new Response(sequenceReport(api,report,sample.openRows)).text();
    const expected = await new Response(old.orderedReport(createCursor({count}).openRows)).text();
    assert.equal(html,expected);
    if (count <= 4) {
        const dom = parse(html,{scriptingEnabled:false});
        const rows=nodes(dom).filter(n=>n.tagName==='tr').slice(1);
        assert.equal(rows.length,count);
        for(let i=0;i<count;i++) {
            const item=itemAt(i+1);
            assert.deepEqual(rows[i].childNodes.filter(n=>['th','td'].includes(n.tagName)).map(text),
                [String(item.id),item.name,String(item.available)]);
        }
        assert.equal(nodes(dom).filter(n=>['img','script','template'].includes(n.tagName)).length,0);
    }
    evidence.outputs.push({count,bytes:Buffer.byteLength(html),sha256:hash(html),stats:sample.stats});
}
assert.equal(await new Response(baseline.renderToStream((async function*(){yield 'unused';})())).text(),'[object AsyncGenerator]');
const reason=Error('next failed');
for(const name of ['native','sequence']) {
    let returns=0;
    const source={ [Symbol.asyncIterator](){return this;}, next(){return Promise.reject(reason);},
        return(){returns++;return Promise.resolve({done:true});} };
    const stream=name==='native'?ReadableStream.from(source):api.renderSequence(()=>source);
    await assert.rejects(stream.getReader().read(),error=>error===reason);
    await delay(0);
    assert.equal(returns,name==='native'?0:1);
    evidence[name+'NextFailureReturns']=returns;
}
const cursor=createCursor({count:16});
const reader=sequenceReport(api,report,cursor.openRows).getReader();
await delay(10);assert.equal(cursor.stats.opened,0);
assert.equal(new TextDecoder().decode((await reader.read()).value),report.shell);
await delay(10);assert.equal(cursor.stats.requested,0);
for(let i=1;i<=4;i++) {await reader.read();await delay(10);assert.equal(cursor.stats.requested,i);}
await reader.cancel();assert.equal(cursor.stats.released,1);assert.equal(cursor.stats.aborted,1);
evidence.pausedDirect={...cursor.stats};

let release;
const held=new Promise(resolve=>{release=resolve;});
const server=await startReportServer({extra:{
    sequence:(openRows,signal)=>sequenceReport(api,report,openRows,signal),
    held:(openRows,signal)=>sequenceReport(api,report,async function*(work){
        await held; work.throwIfAborted(); yield* openRows(work);
    },signal)
}});
const origin=server.origin;
async function until(predicate) {
    const end=Date.now()+5000;
    while(!predicate()){if(Date.now()>end)throw Error('Timed out');await delay(10);}
}
const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
try {
    const head=await fetch(origin+'/?mode=sequence&count=4',{method:'HEAD'});
    assert.equal(head.status,200);assert.equal(head.body,null);assert.equal(server.runs.length,0);
    const preflight=await fetch(origin+'/?mode=sequence&before=1');
    assert.equal(preflight.status,503);
    const good=await fetch(origin+'/?mode=sequence&count=4&delay=0');
    assert.equal(good.status,200);assert.match(good.headers.get('content-security-policy'),/script-src 'none'/);
    assert.equal(hash(await good.text()),evidence.outputs[2].sha256);
    const buffered=await fetch(origin+'/?mode=buffered&count=4&delay=0&failAt=2');
    assert.equal(buffered.status,500);
    const bad=await fetch(origin+'/?mode=sequence&count=4&delay=80&failAt=2');
    assert.equal(bad.status,200);
    const badReader=bad.body.getReader();let partial='';
    await assert.rejects(async()=>{
        for(;;){const result=await badReader.read();if(result.done)break;partial+=new TextDecoder().decode(result.value);}
    });
    assert.match(partial,/data-row="1"/);assert.doesNotMatch(partial,/id="report-complete"/);
    const slow=await fetch(origin+'/?mode=sequence&count=10&delay=650');
    const run=server.runs.at(-1), slowReader=slow.body.getReader();
    await slowReader.read();
    await until(()=>run.stats.requested===1);
    await slowReader.cancel();
    await until(()=>run.stats.released===1);
    assert.equal(run.disconnected,true);assert.equal(run.stats.aborted,1);
    assert.equal(run.stats.yielded,0);
    evidence.http={head:true,preflight:503,complete:200,bufferedFailure:500,partialStatus:200,partialFooterAbsent:true,disconnect:run.stats};

    const context=await browser.newContext({javaScriptEnabled:false,viewport:{width:640,height:720}});
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const page=await context.newPage();
    const response=await page.goto(origin+'/?mode=held&count=4&delay=0',{waitUntil:'commit'});
    assert.equal(response.status(),200);
    await page.locator('table thead').waitFor();
    assert.equal(await page.locator('tbody tr').count(),0);
    assert.equal(await page.locator('#report-complete').count(),0);
    assert.equal(server.runs.at(-1).stats.opened,0);
    release();
    await page.locator('#report-complete').waitFor();
    await page.waitForLoadState('load');
    const actual=await page.locator('tbody tr').evaluateAll(rows=>rows.map(row=>[...row.children].map(cell=>cell.textContent)));
    assert.deepEqual(actual,[1,2,3,4].map(id=>{const item=itemAt(id);return[String(id),item.name,String(item.available)];}));
    assert.equal(await page.locator('script,img,template,[data-lume-boundary]').count(),0);
    evidence.browser={version:browser.version(),javascriptEnabled:false,heldHeaderRows:0,completeRows:actual,completeMarker:true};
    await context.close();
    console.log(JSON.stringify(evidence,null,2));
}finally{
    release(); await browser.close(); await server.close();
}
