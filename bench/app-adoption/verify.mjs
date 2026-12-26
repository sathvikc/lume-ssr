import assert from 'node:assert/strict';
import { request } from 'node:http';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { serve, unsafe, item } from './app.mjs';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const hash = value => createHash('sha256').update(value).digest('hex');
async function until(check) { for (let i=0;i<500;i++) { if (check()) return; await delay(10); } throw new Error('timed out'); }
function wire(url, { method='GET', paused=false }={}) {
    return new Promise((resolve,reject) => {
        const req = request(url, { method, agent:false }, res => {
            const chunks=[];
            let first;
            const ended = new Promise(done => {
                res.on('data', b => { chunks.push(b); first ??= performance.now(); if (paused && chunks.length===1) res.pause(); });
                res.once('end', () => done({complete: res.complete, body: Buffer.concat(chunks)}));
                res.once('error', () => done({complete: false, body: Buffer.concat(chunks)}));
                res.once('aborted', () => done({complete: false, body: Buffer.concat(chunks)}));
            });
            resolve({ res, req, ended, chunks, first:()=>first });
        });
        req.on('error', reject); req.end();
    });
}
async function get(url, status, options) {
    const w = await wire(url, options); const r=await w.ended;
    assert.equal(w.res.statusCode,status); assert.match(w.res.headers['content-type'],/^text\/html/);
    assert.equal(w.res.headers['cache-control'],'no-store'); assert.match(w.res.headers['content-security-policy'],/default-src 'none'/);
    return r;
}
const executablePath=process.argv[2] === '-' ? null : process.argv[2];
const browser=executablePath ? await chromium.launch({executablePath,chromiumSandbox:true}) : null;
const results={node:process.version,browser:browser?.version() ?? null, engines:{}};
try {
    for (const engine of process.argv[3] ? [process.argv[3]] : ['lume','manual','kita','preact']) {
        const {server,runs}=serve(engine); server.listen(0,'127.0.0.1'); await once(server,'listening');
        const base=`http://127.0.0.1:${server.address().port}`;
        try {
            const r={}; results.engines[engine]=r;
            assert.equal((await get(base+'/report',200,{method:'HEAD'})).body.length,0);
            assert.equal(runs.size,0);
            await get(base+'/report?before=1',500); await get(base+'/report?count=513',400);
            await get(base+'/missing',404); await get(base+'/search',405,{method:'POST'});
            const buffered=await get(base+'/report?buffered=1&id=buffered',200);
            const failed=await get(base+'/report?buffered=1&fail=2&id=fail-buffer',500);
            assert.equal(failed.body.toString(),'Render failed'); assert.equal(runs.get('fail-buffer').released,1);
            const w=await wire(base+'/report?hold=1&id=held');
            await until(()=>runs.get('held')?.release && w.chunks.length);
            assert.match(Buffer.concat(w.chunks).toString(),/<caption>Workshop stock<\/caption>/);
            assert.equal(runs.get('held').yielded,0); assert.ok(!Buffer.concat(w.chunks).includes('data-row'));
            r.shellBytes=Buffer.concat(w.chunks).length;
            runs.get('held').release(); const held=await w.ended;
            assert.equal(held.complete,true); assert.deepEqual(held.body,buffered.body);
            r.small={bytes:held.body.length,sha256:hash(held.body),firstSemanticBytesBeforeRow:true};
            const lateWire=await wire(base+'/report?fail=3&hold=1&holdAt=3&id=late');
            await until(()=>runs.get('late')?.release && Buffer.concat(lateWire.chunks).includes('data-row=\"2\"'));
            assert.equal(lateWire.res.statusCode,200); runs.get('late').release(); const late=await lateWire.ended;
            assert.equal(late.complete,false); assert.ok(!late.body.includes('id="complete"'));
            assert.equal(runs.get('late').released,1); r.late={complete:late.complete,bytes:late.body.length,rows:runs.get('late').yielded};
            const cancel=await wire(base+'/report?hold=1&id=cancel');
            await until(()=>runs.get('cancel')?.release && cancel.chunks.length); cancel.req.destroy(); await cancel.ended;
            await until(()=>runs.get('cancel').released===1); assert.equal(runs.get('cancel').aborted,1);
            assert.equal(runs.get('cancel').yielded,0); r.cancel={released:1,aborted:1,rows:0};
            const count=Number(process.env.APP_ROWS ?? 128);
            const slow=await wire(base+`/report?count=${count}&length=32768&id=slow`,{paused:true});
            await until(()=>slow.chunks.length); await delay(150); const n=runs.get('slow').yielded;
            // A kernel buffer can absorb the entire 4 MiB report; preserve this outcome.
            const lookup=await get(base+'/search?q='+encodeURIComponent(unsafe),200); assert.ok(lookup.complete);
            await delay(100); const after=runs.get('slow').yielded; if (n<count) assert.equal(after,n);
            slow.res.resume(); const full=await slow.ended; assert.equal(full.complete,true);
            const control=await get(base+`/report?count=${count}&length=32768&buffered=1&id=large-control`,200);
            assert.deepEqual(full.body,control.body); const stats=runs.get('slow'); assert.equal(stats.released,1);
            r.slow={count,stoppedBeforeExhaustion:n<count,pausedRows:n,afterSibling:after,bytes:full.body.length,sha256:hash(full.body),drains:stats.drains,peakWritable:stats.peakWritable,sampledHeap:stats.peakHeap,sampledRSS:stats.peakRSS};
            if(browser) {
                r.browser=[];
                for(const javaScriptEnabled of [false,true]) {
                    const ctx=await browser.newContext({javaScriptEnabled,viewport:{width:390,height:844}}); const page=await ctx.newPage();
                    try {
                        await page.goto(base+'/search'); await page.getByLabel('Search').fill(unsafe);
                        await Promise.all([page.waitForURL(url=>url.searchParams.get('q')===unsafe),page.getByRole('button',{name:'Find'}).click()]);
                        assert.equal(await page.getByLabel('Search').inputValue(),unsafe);
                        assert.equal(await page.locator('#query').textContent(),unsafe);
                        assert.equal(await page.locator('li').textContent(),unsafe);
                        assert.equal(await page.locator('img,script').count(),0);
                        const key='browser-'+javaScriptEnabled;
                        const go=page.goto(base+'/report?hold=1&id='+key,{waitUntil:'load'});
                        await until(()=>runs.get(key)?.release); await page.getByRole('heading',{name:'Stock report'}).waitFor();
                        assert.equal(await page.locator('tbody tr').count(),0);
                        runs.get(key).release(); await go;
                        assert.equal(await page.locator('tbody tr').count(),4);
                        assert.equal(await page.locator('tbody th').first().textContent(),item(1));
                        assert.equal(await page.locator('#complete').textContent(),'Report complete.');
                        assert.equal(await page.locator('img,script').count(),0);
                        const width=await page.locator('body').evaluate(el=>el.scrollWidth); // layout, not JS app behavior
                        r.browser.push({javaScriptEnabled,formValue:true,visibleShellBeforeRows:true,rows:4,viewport:390,bodyScrollWidth:width});
                    } finally { await ctx.close(); }
                }
            }
        } finally { server.closeAllConnections(); await new Promise(resolve=>server.close(resolve)); }
    }
} finally { await browser?.close(); }
console.log(JSON.stringify(results,null,2));
