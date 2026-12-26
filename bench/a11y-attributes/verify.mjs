import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { parse } from 'parse5';
import { probe } from './a11y-attributes.js';

const [chrome, expectedMode='candidate'] = process.argv.slice(2);
assert.ok(chrome);
const {html,warnings,attrs}=await probe();
const nodes=node=>[node,...(node.childNodes??[]).flatMap(nodes)];
const tree=nodes(parse(html,{scriptingEnabled:false}));
const parsed={};
for(const [id,attr] of Object.entries(attrs)){
    const node=tree.find(n=>n.attrs?.some(a=>a.name==='id'&&a.value===id));
    assert.ok(node,id);
    parsed[id]=node.attrs.find(a=>a.name===attr)?.value??null;
}
const missing=Object.keys(parsed).filter(id=>parsed[id]===null);
const unexpected=Object.keys(parsed).filter(id=>(warnings[id].length>0)!==missing.includes(id));
if(expectedMode==='candidate')assert.deepEqual(unexpected,[]);
else assert.ok(unexpected.length>0);
assert.equal(parsed['img-empty'],'');assert.equal(parsed['img-label'],'Tea & <coffee>');
const server=createServer((req,res)=>{
    const path=new URL(req.url,'http://localhost').pathname;
    if(path==='/pixel.svg'){
        res.writeHead(200,{'content-type':'image/svg+xml'});res.end('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="blue"/></svg>');return;
    }
    if(path==='/frame'){res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><title>Stock</title><p>Stock frame</p>');return;}
    res.writeHead(200,{'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; img-src 'self'; frame-src 'self'; script-src 'none'"});res.end(html);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
try{
    const context=await browser.newContext({javaScriptEnabled:false});
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const page=await context.newPage();await page.goto(origin);
    const dom={};
    for(const [id,attr] of Object.entries(attrs))dom[id]=await page.locator('#'+id).getAttribute(attr);
    assert.deepEqual(dom,parsed);
    const links=await page.getByRole('link').allTextContents();
    assert.deepEqual(links,['Real link','Empty URL link']);
    await page.locator('#start').focus();
    const tabOrder=[];
    for(let i=0;i<3;i++){await page.keyboard.press('Tab');tabOrder.push(await page.locator(':focus').getAttribute('id'));}
    assert.deepEqual(tabOrder,['link-upper-attr','link-empty','end']);
    assert.equal(await page.getByRole('img',{name:'Uppercase label'}).count(),1);
    assert.equal(await page.getByRole('img',{name:'Tea & <coffee>'}).count(),1);
    assert.equal(await page.locator('#img-empty').getAttribute('alt'),'');
    await page.locator('summary').focus();await page.keyboard.press('Enter');
    assert.equal(await page.locator('#disclosure').getAttribute('open'),'');
    await page.locator('#popover-trigger').focus();await page.keyboard.press('Enter');
    assert.equal(await page.locator('#popover:popover-open').count(),1);
    await page.keyboard.press('Escape');assert.equal(await page.locator('#popover:popover-open').count(),0);
    assert.equal(await page.locator('#state').getAttribute('aria-pressed'),'false');
    assert.equal(await page.locator('[role=checkbox]').getAttribute('aria-checked'),'mixed');
    assert.equal(await page.locator('svg').getAttribute('aria-hidden'),'true');
    assert.equal(await page.locator('script').count(),0);
    const cdp=await context.newCDPSession(page);
    const ax=(await cdp.send('Accessibility.getFullAXTree')).nodes;
    const named=(role,name)=>ax.find(n=>n.role?.value===role&&n.name?.value===name);
    const state=(node,key)=>node?.properties?.find(p=>p.name===key)?.value?.value;
    const accessibility={
        links: ['Real link','Empty URL link'].map(name=>Boolean(named('link',name))),
        images: ['Uppercase label','Tea & <coffee>'].map(name=>Boolean(named('image',name))),
        pressed: state(named('button','Saved'),'pressed'),
        checked: state(named('checkbox','Mixed state'),'checked')
    };
    assert.deepEqual(accessibility,{links:[true,true],images:[true,true],pressed:'false',checked:'mixed'});
    await cdp.detach();
    console.log(JSON.stringify({chrome:browser.version(),bytes:Buffer.byteLength(html),sha256:createHash('sha256').update(html).digest('hex'),missing,unexpected,warnings,parsed,links,tabOrder,accessibility,native:{detailsOpened:true,popoverOpenedAndClosed:true,ariaPressed:'false',ariaChecked:'mixed',svgHidden:'true'}},null,2));
    await context.close();
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
