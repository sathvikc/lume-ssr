import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { html, format } from './cssom-style.js';

const [chrome,mode='candidate']=process.argv.slice(2);
assert.ok(chrome);
const server=createServer((req,res)=>{
    res.writeHead(200,{'content-type':'text/html; charset=utf-8',
        'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'none'"});
    res.end('<!doctype html><html lang="en"><meta charset="utf-8"><title>CSSOM style audit</title>'+html+'</html>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
try{
    const context=await browser.newContext({javaScriptEnabled:false});
    await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const page=await context.newPage();await page.goto(origin);
    const observe=id=>page.locator('#'+id).evaluate(card=>{
        const box=card.querySelector('.badge'),rect=box.getBoundingClientRect(),frame=card.getBoundingClientRect();
        return {float:getComputedStyle(box).cssFloat,x:rect.x-frame.x,width:rect.width,height:rect.height,
            inline:box.style.getPropertyValue('float')};
    });
    const layout={};
    for(const id of ['alias-right','literal-right','native-right','string-right','alias-left','literal-left','factory','ordered-aliases','ordered-literal']){
        layout[id]=await observe(id);
    }
    // The test harness (not application script) performs the direct CSSOM
    // assignment after recording the original no-JS HTML parse and layout.
    assert.equal(layout['native-right'].float,'none');
    await page.locator('#native-right .badge').evaluate(box=>{box.style.cssFloat='right';});
    const cssom=await observe('native-right');
    assert.deepEqual(cssom,layout['literal-right']);
    assert.deepEqual(layout['literal-right'],layout['string-right']);
    assert.deepEqual(layout['literal-right'],{float:'right',x:180,width:60,height:30,inline:'right'});
    assert.deepEqual(layout['literal-left'],{float:'left',x:0,width:60,height:30,inline:'left'});
    assert.deepEqual(layout['ordered-aliases'],layout['literal-right']);
    const expectedRight=mode==='candidate'?layout['literal-right']:layout['native-right'];
    const expectedLeft=mode==='candidate'?layout['literal-left']:layout['native-right'];
    assert.deepEqual(layout['alias-right'],expectedRight);
    assert.deepEqual(layout['alias-left'],expectedLeft);
    assert.deepEqual(layout.factory,expectedRight);
    assert.deepEqual(layout['ordered-literal'],mode==='candidate'?layout['literal-right']:layout['literal-left']);
    const theme=await page.locator('#theme').evaluate(el=>{
        const css=getComputedStyle(el);return {upper:css.getPropertyValue('--AccentColor').trim(),lower:css.getPropertyValue('--accentColor').trim(),color:css.color,opacity:css.opacity,margin:css.marginTop,width:css.width};
    });
    assert.deepEqual(theme,{upper:'red',lower:'blue',color:'rgb(255, 0, 0)',opacity:'0.5',margin:'0px',width:'60px'});
    const numeric=await page.locator('#numeric').evaluate(el=>({width:el.style.getPropertyValue('width'),opacity:getComputedStyle(el).opacity}));
    assert.deepEqual(numeric,{width:'',opacity:'0.5'});
    const clamp=await page.locator('#clamp').evaluate(el=>({height:el.getBoundingClientRect().height,clamp:getComputedStyle(el).webkitLineClamp}));
    assert.deepEqual(clamp,{height:40,clamp:'2'});
    assert.equal(await page.locator('#escape').getAttribute('style'),'--label: "<marker> &copy;');
    assert.equal(await page.locator('marker,[data-extra],script').count(),0);
    assert.equal(format.alias,mode==='candidate'?'float: right':'css-float: right');
    assert.equal(format.literal,'float: right');assert.equal(format.helper,'css-float');
    assert.equal(format.custom,'--cssFloat: left; --CssFloat: right');
    assert.equal(format.invalidValues,'color: null; width: undefined');
    assert.equal(format.invalidName,'css-float&quot; data-extra=&quot;x: right&quot;&amp;');
    console.log(JSON.stringify({chrome:browser.version(),html:{bytes:Buffer.byteLength(html),sha256:createHash('sha256').update(html).digest('hex')},layout,cssom,theme,numeric,clamp,format},null,2));
    await context.close();
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
