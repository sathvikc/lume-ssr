import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {createHash} from 'node:crypto';
import {gzipSync,brotliCompressSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import {rows,note} from './view.js';
const [playwright,executablePath,serverNode=process.execPath]=process.argv.slice(2);
const {chromium}=await import(pathToFileURL(playwright));
const worker=fork(new URL('worker.mjs',import.meta.url),[],{execPath:serverNode,execArgv:['--unhandled-rejections=strict']});
const pending=new Map();let id=0;
worker.on('message',m=>{const p=pending.get(m.id);if(!p)return;pending.delete(m.id);m.error?p.reject(Error(m.error)):p.resolve(m.result);});
worker.on('error',e=>{for(const p of pending.values())p.reject(e);pending.clear();});
worker.on('exit',(c,s)=>{for(const p of pending.values())p.reject(Error('worker exited '+(s??c)));pending.clear();});
const rpc=(command,value)=>new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});worker.send({id:key,command,value});});
const {origin,node}=await rpc('start');
const browser=await chromium.launch({executablePath,chromiumSandbox:true});
const receipt={serverNode:node,browser:browser.version(),demand:await rpc('demand'),browserCases:{},httpCases:{}};
const hash=b=>createHash('sha256').update(b).digest('hex');
const size=b=>({bytes:b.length,gzip:gzipSync(b).length,brotli:brotliCompressSync(b).length,sha256:hash(b)});
const prepare=(key,options={})=>rpc('prepare',{id:key,options});
const release=(key,gate)=>rpc('release',{id:key,key:gate});
const stats=key=>rpc('stats',key);
async function until(key,predicate){
    const end=Date.now()+10000;
    for(;;){const s=await stats(key);if(predicate(s))return s;if(Date.now()>end)throw Error(key+' timed out: '+JSON.stringify(s));await sleep(20);}
}
function final(s){
    assert.equal(s.opened,1);assert.equal(s.requested,rows.length);assert.equal(s.yielded,rows.length);
    assert.equal(s.released,1);assert.equal(s.returned,0);assert.equal(s.rowPending,0);assert.equal(s.rowPeak,1);
}
async function openContext(key,kind,js,options={}){
    await prepare(key,options);
    const context=await browser.newContext({javaScriptEnabled:js,viewport:{width:390,height:844}});
    const page=await context.newPage();
    const requests=[],statuses=[],errors=[];
    page.on('request',req=>requests.push(req.url().replace(origin,'')));
    page.on('response',r=>statuses.push([r.url().replace(origin,''),r.status()]));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    const response=await page.goto(origin+'/'+kind+'/report/'+key,{waitUntil:'commit'});
    assert.equal(response.status(),200);
    await page.getByRole('heading',{name:'Stock report'}).waitFor();
    await page.getByRole('link',{name:'Open supplier note separately'}).waitFor();
    const frame=page.frameLocator('iframe[title="Supplier note"]');
    assert.equal(await page.locator('iframe').getAttribute('sandbox'),'');
    return {context,page,frame,requests,statuses,errors};
}
function network(c,key,kind,summaryStatus){
    assert.equal(c.requests.filter(s=>s==='/'+kind+'/report/'+key).length,1);
    assert.equal(c.requests.filter(s=>s==='/'+kind+'/summary/'+key).length,1);
    assert.ok(c.requests.every(s=>s.startsWith('/'+kind+'/')));
    assert.ok(c.statuses.some(([url,status])=>url==='/'+kind+'/summary/'+key&&status===summaryStatus));
}
try{
    for(const kind of ['native','lume'])for(const js of [false,true])for(const summaryFirst of [true,false]){
        const key=kind+'-'+(js?'on':'off')+'-'+(summaryFirst?'note':'rows');
        const c=await openContext(key,kind,js);
        try{
            const initial=await until(key,s=>s.summaryStarted===1&&s.requested===1);
            assert.equal(initial.yielded,0);assert.equal(initial.summaryFinished,0);
            assert.equal(await c.page.locator('tbody tr').count(),0);
            if(summaryFirst){
                await release(key,'summary');
                await c.frame.locator('#note').waitFor();
                assert.equal(await c.frame.locator('#note').textContent(),note);
                assert.equal((await stats(key)).yielded,0);
                assert.equal(await c.page.locator('#report-complete').count(),0);
            }
            await release(key,'first');
            await c.page.locator('tr[data-row="1"]').waitFor();
            const partial=await until(key,s=>s.requested===2);
            assert.equal(partial.yielded,1);assert.equal(await c.page.locator('tbody tr').count(),1);
            assert.equal(await c.page.locator('tr[data-row="1"] td').first().textContent(),rows[0].name);
            await release(key,'rest');
            await c.page.locator('#report-complete').waitFor();
            if(!summaryFirst){
                assert.equal((await stats(key)).summaryFinished,0);
                await release(key,'summary');
            }
            await c.frame.locator('#note').waitFor();
            assert.equal(await c.frame.locator('#note').textContent(),note);
            await c.page.waitForLoadState('load');
            const actual=await c.page.locator('tbody tr').allTextContents();
            assert.deepEqual(actual,rows.map(row=>''+row.id+row.name+row.available));
            assert.equal(await c.page.locator('coffee,script').count(),0);
            assert.equal(await c.frame.locator('extra,script').count(),0);
            const s=await until(key,x=>x.mainClosed===1&&x.summaryFinished===1);final(s);
            network(c,key,kind,200);assert.equal(c.errors.length,0);
            // Keyboard-reachable direct link, no traps or script required.
            await c.page.keyboard.press('Tab');
            assert.equal(await c.page.locator(':focus').getAttribute('href'),'/'+kind+'/summary/'+key);
            receipt.browserCases[key]={initial,partial,final:s,rows:actual.length,first:actual[0],last:actual.at(-1),note,requests:c.requests.length,keyboardLink:true};
        }finally{await c.context.close();}
    }
    for(const kind of ['native','lume']){
        const key=kind+'-summary-failure';
        const c=await openContext(key,kind,false,{failSummary:true});
        try{
            await until(key,s=>s.summaryStarted===1&&s.requested===1);
            await release(key,'summary');await c.frame.locator('#note').waitFor();
            assert.match(await c.frame.locator('#note').textContent(),/Note unavailable/);
            await release(key,'first');await release(key,'rest');
            await c.page.locator('#report-complete').waitFor();await c.page.waitForLoadState('load');
            const s=await until(key,x=>x.mainClosed===1);final(s);network(c,key,kind,503);
            receipt.browserCases[key]={final:s,main:200,summary:503};
        }finally{await c.context.close();}
        const blocked=kind+'-blocked';
        const b=await openContext(blocked,kind,true,{blocked:true});
        try{
            await release(blocked,'first');await release(blocked,'rest');await b.page.locator('#report-complete').waitFor();
            await b.page.waitForLoadState('load');
            const s=await until(blocked,x=>x.mainClosed===1);final(s);assert.equal(s.summaryStarted,0);
            assert.ok(b.errors.some(e=>/frame-src/.test(e)),JSON.stringify(b.errors));
            await release(blocked,'summary');await b.page.keyboard.press('Tab');await b.page.keyboard.press('Enter');
            await b.page.locator('#note').waitFor();assert.equal(await b.page.locator('#note').textContent(),note);
            receipt.browserCases[blocked]={final:s,cspBlocked:true,directLink:true};
        }finally{await b.context.close();}
        const cancel=kind+'-cancel';
        const d=await openContext(cancel,kind,false);
        await until(cancel,s=>s.summaryStarted===1&&s.rowPending===1);await d.context.close();
        const stopped=await until(cancel,s=>s.released===1&&s.summaryAborted===1&&s.rowPending===0);
        assert.equal(stopped.returned,1);assert.equal(stopped.yielded,0);
        receipt.browserCases[cancel]={final:stopped};
    }
    // Direct actual HTTP control: HEAD starts neither task; held note can finish
    // before a later failure in the committed report, with no success footer.
    for(const kind of ['native','lume']){
        const failureHead=kind+'-head-failure';await prepare(failureHead,{failSummary:true});
        const failedHead=await fetch(origin+'/'+kind+'/summary/'+failureHead,{method:'HEAD'});
        assert.equal(failedHead.status,503);assert.equal(await failedHead.text(),'');
        const method=await fetch(origin+'/'+kind+'/report/'+failureHead,{method:'POST'});
        assert.equal(method.status,405);assert.equal(method.headers.get('allow'),'GET, HEAD');
        const before=await stats(failureHead);assert.equal(before.opened,0);assert.equal(before.summaryStarted,0);
        receipt.httpCases[failureHead]={status:503,noBody:true,method:405,stats:before};
        const key=kind+'-late';await prepare(key,{failRow:true});
        const root=origin+'/'+kind+'/report/'+key,child=origin+'/'+kind+'/summary/'+key;
        const head=await fetch(root,{method:'HEAD'}),headNote=await fetch(child,{method:'HEAD'});
        assert.equal(head.status,200);assert.equal(headNote.status,200);assert.equal(await head.text(),'');assert.equal(await headNote.text(),'');
        assert.equal((await stats(key)).opened,0);assert.equal((await stats(key)).summaryStarted,0);
        const response=await fetch(root);assert.equal(response.status,200);const reader=response.body.getReader();
        let partial=new TextDecoder().decode((await reader.read()).value);assert.match(partial,/<iframe /);
        const summary=fetch(child);await until(key,s=>s.summaryStarted===1&&s.requested===1);
        await release(key,'summary');const info=await summary;assert.equal(info.status,200);const infoText=await info.text();
        assert.match(infoText,/Order &lt;extra&gt; parts &amp; tea/);
        await release(key,'first');
        while(!partial.includes('Tea &amp; &lt;coffee&gt;')){const chunk=await reader.read();assert.equal(chunk.done,false);partial+=new TextDecoder().decode(chunk.value);}
        await release(key,'rest');
        await assert.rejects((async()=>{for(;;){const chunk=await reader.read();if(chunk.done)break;partial+=new TextDecoder().decode(chunk.value);}})());
        assert.ok(!partial.includes('report-complete'));
        const s=await until(key,x=>x.released===1&&x.mainClosed===1);assert.equal(s.returned,1);assert.equal(s.yielded,1);
        receipt.httpCases[key]={headNoWork:true,primary:200,incomplete:true,summary:200,final:s};
        const bytesKey=kind+'-bytes';await prepare(bytesKey);for(const gate of ['first','rest','summary'])await release(bytesKey,gate);
        const main=await fetch(origin+'/'+kind+'/report/'+bytesKey),summaryResponse=await fetch(origin+'/'+kind+'/summary/'+bytesKey);
        const mainText=await main.text(),summaryText=await summaryResponse.text();
        assert.match(mainText,/Report complete/);assert.match(summaryText,/Order &lt;extra&gt; parts &amp; tea/);
        receipt.httpCases[bytesKey]={main:size(Buffer.from(mainText)),normalizedMain:size(Buffer.from(mainText.replaceAll('/'+kind+'/summary/'+bytesKey,'/kind/summary/id'))),summary:size(Buffer.from(summaryText))};
    }
    console.log(JSON.stringify(receipt,null,2));
}finally{await browser.close();await rpc('close');}
