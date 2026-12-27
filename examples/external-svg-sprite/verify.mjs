import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {gzipSync,brotliCompressSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import {iconHref,asset,label} from './view.js';
const [playwright,pngjs,executablePath,serverNode=process.execPath]=process.argv.slice(2);
const {chromium}=await import(pathToFileURL(playwright));
const {PNG}=await import(pathToFileURL(pngjs));
const worker=fork(new URL('worker.mjs',import.meta.url),[],{execPath:serverNode,execArgv:['--unhandled-rejections=strict']});
const [{origin,node}]=await once(worker,'message');
const browser=await chromium.launch({executablePath,chromiumSandbox:true});
const receipt={serverNode:node,browser:browser.version(),cases:{},bodies:{}};
const size=s=>{const b=Buffer.from(s);return {bytes:b.length,gzip:gzipSync(b).length,brotli:brotliCompressSync(b).length,sha256:createHash('sha256').update(b).digest('hex')};};
async function hits(){const waiting=once(worker,'message');worker.send('hits');return (await waiting)[0].hits;}
const boxes={ready:[2,3,12,6],waiting:[6,2,4,12],next:[2,4,12,8],empty:[0,0,0,0]};
const colors={ready:[25,135,84],waiting:[194,103,27],next:[36,87,214],empty:[255,255,255]};
const expected=[boxes.ready,boxes.waiting,boxes.ready,boxes.waiting,boxes.ready,boxes.waiting,boxes.next];
const namespace='http://www.w3.org/2000/svg',xlink='http://www.w3.org/1999/xlink';
const snapshot=page=>page.evaluate(()=>[...document.querySelectorAll('use')].map(u=>{
    const b=u.getBBox(),svg=u.ownerSVGElement;
    return {box:[b.x,b.y,b.width,b.height],namespace:u.namespaceURI,outer:svg.namespaceURI,
        viewBox:svg.getAttribute('viewBox'),aspect:svg.getAttribute('preserveAspectRatio'),
        href:u.getAttributeNS(null,'href'),legacy:u.getAttributeNS('http://www.w3.org/1999/xlink','href'),
        wrong:u.getAttributeNS(null,'xlinkhref'),declaration:svg.getAttributeNS('http://www.w3.org/2000/xmlns/','xlink')};
}));
async function ready(page,expectedBoxes){
    const end=Date.now()+10000;
    for(;;){
        const state=await snapshot(page);
        if(JSON.stringify(state.map(x=>x.box))===JSON.stringify(expectedBoxes)){
            for(const x of state){assert.equal(x.namespace,namespace);assert.equal(x.outer,namespace);
                assert.equal(x.viewBox,'0 0 16 16');assert.equal(x.aspect,'xMidYMid meet');}
            return state;
        }
        if(Date.now()>end)throw Error('unexpected boxes '+JSON.stringify(state));await sleep(25);
    }
}
async function pixel(locator){const image=PNG.sync.read(await locator.screenshot());const i=(Math.floor(image.height/2)*image.width+Math.floor(image.width/2))*4;return [...image.data.subarray(i,i+3)];}
async function context(){
    const ctx=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844},deviceScaleFactor:1});
    const page=await ctx.newPage(),requests=[],errors=[];
    page.on('request',r=>requests.push(r.url().replace(origin,'')));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    return {ctx,page,requests,errors};
}
try{
    for(const name of ['https://example.invalid/icon.svg#ready','javascript:bad','ready" onload="bad'])assert.throws(()=>iconHref(name,'external'),/Unknown icon/);
    for(const kind of ['native','sync','resolved','ordered']){
        for(const strategy of ['inline','external']){
            const c=await context();
            try{
                const before=await hits(),root='/'+kind+'/'+strategy;
                const response=await c.page.goto(origin+root+'/one');assert.equal(response.status(),200);
                const state=await ready(c.page,expected);
                const sampled=[await pixel(c.page.locator('li svg').nth(0)),await pixel(c.page.locator('li svg').nth(1)),await pixel(c.page.locator('a svg'))];
                assert.deepEqual(sampled,[colors.ready,colors.waiting,colors.next]);
                assert.equal(await c.page.locator('li').first().textContent(),' '+label);
                assert.equal(await c.page.locator('script,review').count(),0);
                assert.equal(await c.page.locator('li svg').first().getAttribute('aria-hidden'),'true');
                for(const x of state){assert.ok(x.href.startsWith(strategy==='external'?asset+'#':'#'));assert.equal(x.legacy,null);}
                const cold=(await hits())-before;
                assert.equal(cold,strategy==='external'?1:0);
                await c.page.keyboard.press('Tab');assert.equal(await c.page.locator(':focus').getAttribute('id'),'next-report');
                const [navigation]=await Promise.all([c.page.waitForNavigation(),c.page.keyboard.press('Enter')]);assert.equal(navigation.status(),200);
                await ready(c.page,expected);
                const warm=(await hits())-before-cold;
                assert.equal(c.page.url(),origin+root+'/two');assert.ok(c.requests.every(u=>u===asset||u.startsWith(root)));
                assert.equal(c.errors.length,0,JSON.stringify(c.errors));
                assert.equal(await c.page.getByRole('link',{name:'Next report'}).count(),1);
                receipt.cases[kind+'-'+strategy]={state,sampled,coldSpriteGETs:cold,nextPageSpriteGETs:warm,linkName:await c.page.getByRole('link',{name:'Next report'}).count(),keyboard:true};
            }finally{await c.ctx.close();}
        }
        const c=await context();
        try{
            const before=await hits(),response=await c.page.goto(origin+'/'+kind+'/migration');assert.equal(response.status(),200);
            const state=await ready(c.page,[boxes.ready,boxes.waiting,boxes.ready,boxes.empty]);
            assert.deepEqual(state.map(x=>[x.href,x.legacy,x.wrong]),[[asset+'#ready',null,null],[null,asset+'#waiting',null],[asset+'#ready',asset+'#waiting',null],[null,null,asset+'#ready']]);
            assert.deepEqual(state.map(x=>x.declaration),[xlink,xlink,xlink,null]);
            assert.equal(await c.page.getByRole('img',{name:label}).count(),1);
            const sample=await pixel(c.page.locator('svg').nth(2));assert.deepEqual(sample,colors.ready);
            assert.equal((await hits())-before,1);
            receipt.cases[kind+'-migration']={state,precedencePixel:sample,accessibleName:label,spriteGETs:1};
        }finally{await c.ctx.close();}
        const b=await context();
        try{
            const before=await hits(),response=await b.page.goto(origin+'/'+kind+'/blocked/one');
            assert.match(response.headers()['content-security-policy'],/img-src 'none'/);
            const state=await ready(b.page,Array(7).fill(boxes.empty));
            const empty=await pixel(b.page.locator('li svg').first());assert.deepEqual(empty,colors.empty);
            assert.equal((await hits())-before,0);assert.ok(b.errors.some(e=>/img-src|Content Security Policy/.test(e)),JSON.stringify(b.errors));
            assert.equal(await b.page.getByRole('link',{name:'Next report'}).count(),1);
            assert.equal(await b.page.locator('li').first().textContent(),' '+label);
            receipt.cases[kind+'-blocked']={state,sampled:empty,spriteGETs:0,visibleText:label,linkName:true,cspError:true};
        }finally{await b.ctx.close();}
    }
    const head=await fetch(origin+asset,{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
    const assetResponse=await fetch(origin+asset);
    assert.equal(assetResponse.headers.get('content-type'),'image/svg+xml; charset=utf-8');
    assert.equal(assetResponse.headers.get('cache-control'),'public, max-age=3600, immutable');
    const sprite=await assetResponse.text();receipt.sprite=size(sprite);
    const normalized={};
    for(const kind of ['native','sync','resolved','ordered'])for(const strategy of ['inline','external']){
        const pages=[];
        for(const p of ['one','two']){
            const response=await fetch(origin+'/'+kind+'/'+strategy+'/'+p);assert.equal(response.status,200);
            const html=await response.text();
            assert.ok(!html.includes('<script'));
            const normalizedBody=html.replaceAll('/'+kind+'/'+strategy+'/','/mode/'+strategy+'/');
            const key=strategy+'/'+p;normalized[key]??=normalizedBody;assert.equal(normalizedBody,normalized[key]);
            pages.push(size(html));
        }
        receipt.bodies[kind+'-'+strategy]={pages};
    }
    console.log(JSON.stringify(receipt,null,2));
}finally{await browser.close();worker.send('close');await once(worker,'exit');}
