import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { renderToStream } from 'lume-ssr';
import { InnerBoundary } from './build/view.js';
import { startServer } from './server.mjs';

const chrome = process.argv[2], screenshot = process.argv[3];
if (!chrome) throw Error('Pass the absolute Chrome executable path');
const { origin, west, upgrade, close } = await startServer();
const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
const noJS = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 640, height: 740 } });
const js = await browser.newContext({ viewport: { width: 640, height: 740 } });
for (const context of [noJS, js]) await context.route('**/*', r =>
    new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
const inspect = (page,id) => page.locator('#'+id).evaluate(host => {
    const root = host.shadowRoot;
    return { shadow: !!root, template: !!host.querySelector('template'), mode: root?.mode ?? null,
        ids: root ? [...root.querySelectorAll('[id]')].map(x=>x.id) : [],
        labelLocal: root ? root.querySelector('label').control === root.querySelector('#units') : null,
        title: root?.querySelector('slot[name=title]').assignedNodes().map(n=>n.textContent).join('') ?? null,
        note: root?.querySelector('#note').textContent ?? null,
        defaultSlot: root?.querySelector('slot:not([name])').assignedElements().map(n=>n.textContent) ?? [],
        imageCount: root?.querySelectorAll('img').length ?? null,
        color: root ? getComputedStyle(root.querySelector('section')).backgroundColor : null,
        documentFindsLocalId: document.getElementById('units') !== null };
});
const expected = (title,note) => ({ shadow:true,template:false,mode:'open',ids:['heading','note','units'],
    labelLocal:true,title,note,defaultSlot:['Ships after review.'],imageCount:0,color:'rgb(255, 255, 255)',documentFindsLocalId:false });
const eastExpected=expected('East workshop','<img src=x onerror=alert(1)> &copy;');
const westExpected=expected('West workshop','West stock ready');
const evidence={};
try {
    const a=await (await fetch(origin+'/')).text(), b=await (await fetch(origin+'/resolved')).text();
    assert.equal(a,b);
    assert.doesNotMatch(a,/<script\b|data-lume-boundary/);
    evidence.bufferedResolved = {bytes:Buffer.byteLength(a),sha256:createHash('sha256').update(a).digest('hex')};
    for(const path of ['/','/resolved']) {
        const page=await noJS.newPage();
        const response=await page.goto(origin+path);
        assert.match(response.headers()['content-security-policy'], /script-src 'none'/);
        assert.deepEqual(await inspect(page,'east'),eastExpected);
        assert.deepEqual(await inspect(page,'west'),westExpected);
        assert.equal(await page.getByRole('heading',{name:'East workshop'}).count(),1);
        assert.equal(await page.getByRole('heading',{name:'West workshop'}).count(),1);
        await page.locator('#east').getByText('More information').focus();
        await page.keyboard.press('Enter');
        assert.equal(await page.locator('#east details').getAttribute('open'),'');
        await page.locator('#east').getByLabel('Units').fill('3');
        await page.locator('#west').getByLabel('Units').fill('4');
        assert.equal(await page.locator('#west').getByLabel('Units').inputValue(),'4');
        if(screenshot && path==='/') await writeFile(screenshot,await page.locator('main').screenshot());
        const [receipt]=await Promise.all([page.waitForNavigation(),page.locator('#east').getByRole('button',{name:'Request'}).click()]);
        assert.equal(receipt.status(),200);
        assert.deepEqual([...new URL(receipt.url()).searchParams],[['card','east'],['units','3']]);
        assert.equal(await page.locator('main p').textContent(),'east: 3');
        await page.close();
    }
    evidence.native={east:eastExpected,west:westExpected,jsDisabled:true,keyboardDetails:true,receipt:[['card','east'],['units','3']]};
    const closed=await noJS.newPage();
    await closed.goto(origin+'/closed');
    assert.equal(await closed.locator('#closed').evaluate(el=>el.shadowRoot),null);
    assert.equal(await closed.locator('#closed template').count(),0);
    const cdp=await noJS.newCDPSession(closed);
    const ax=await cdp.send('Accessibility.getFullAXTree');
    assert(ax.nodes.some(n=>n.role?.value==='heading' && n.name?.value==='Closed example'));
    await cdp.detach(); await closed.close();
    evidence.closed={shadowRoot:null,templateRemoved:true,renderedHeading:true};

    const enhanced=await js.newPage();
    await enhanced.goto(origin+'/enhanced',{waitUntil:'commit'});
    await enhanced.locator('#east').getByLabel('Units').fill('7');
    await enhanced.locator('#east').evaluate(host=>{globalThis.savedRoot=host.shadowRoot;globalThis.savedInput=host.shadowRoot.querySelector('#units');});
    upgrade.release();
    await enhanced.locator('#east output').waitFor();
    assert.equal(await enhanced.locator('#east output').textContent(),'Units selected: 7');
    assert(await enhanced.locator('#east').evaluate(host=>host.shadowRoot===globalThis.savedRoot && host.shadowRoot.querySelector('#units')===globalThis.savedInput));
    await enhanced.locator('#east').getByLabel('Units').fill('9');
    assert.equal(await enhanced.locator('#east output').textContent(),'Units selected: 9');
    evidence.upgrade={preservedRootAndInput:true,valueBefore:7,valueAfter:9};
    await enhanced.close();

    const stream=await js.newPage();
    await stream.goto(origin+'/progressive',{waitUntil:'commit'});
    await stream.getByText('Waiting for west').waitFor();
    await stream.locator('#east').getByLabel('Units').fill('5');
    assert.deepEqual(await inspect(stream,'east'),eastExpected);
    west.release('West stock ready');
    await stream.locator('#west').waitFor({state:'attached'});
    await stream.waitForLoadState('load');
    evidence.progressive={west:await inspect(stream,'west'),eastValue:await stream.locator('#east').getByLabel('Units').inputValue(),fallbackRemoved:await stream.getByText('Waiting for west').count()===0};
    assert.deepEqual(evidence.progressive.west,westExpected);
    assert.equal(evidence.progressive.eastValue,'5');
    assert(evidence.progressive.fallbackRemoved);
    await stream.close();
    for(const [context,path] of [[noJS,'/progressive'],[js,'/blocked']]) {
        const page=await context.newPage();
        await page.goto(origin+path);
        assert.deepEqual(await inspect(page,'east'),eastExpected);
        assert.equal(await page.getByText('Waiting for west').count(),1);
        assert.equal(await page.locator('#west').count(),0);
        await page.close();
    }
    evidence.progressiveFallbacks={jsDisabled:true,cspBlocked:true};
    const reattach=await js.newPage();
    await reattach.goto(origin+'/');
    const cleared=await reattach.locator('#east').evaluate(host=>{
        const previous=host.shadowRoot, root=host.attachShadow({mode:'open'});
        return {sameRoot:root===previous,childCount:root.childNodes.length};
    });
    assert.deepEqual(cleared,{sameRoot:true,childCount:0});
    evidence.reattach=cleared;
    await reattach.close();
    await assert.rejects(async()=>new Response(renderToStream(InnerBoundary,{pending:Promise.resolve('done')})).text(),/Suspense cannot be rendered inside <template>/);
    evidence.innerBoundaryRejected=true;
    console.log(JSON.stringify({node:process.version,browser:browser.version(),playwright:'1.64.1',...evidence},null,2));
} finally {
    await browser.close();
    await close();
}
