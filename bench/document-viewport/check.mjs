// Run from a consumer of lume-ssr. Arguments: old entry, Playwright module, Chrome executable (absolute paths).
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { h, renderDocument } from 'lume-ssr';
const [oldEntry, playwright, executablePath] = process.argv.slice(2);
const old = await import(pathToFileURL(oldEntry));
const { chromium } = await import(pathToFileURL(playwright));
const content = 'width=device-width, initial-scale=1.0, viewport-fit=cover';
const hostile = '"><script>alert(1)</script>&\'\r\n\0';
const head = '<title>Viewport test</title><style>body{margin:0}main{padding-left:env(safe-area-inset-left,0px);width:100%;box-sizing:border-box} @media(max-width:500px){main{color:green}}</style>';
const body = h('main', null, 'Native layout');
const meta = content => h('meta', {name:'viewport', content});
const native = viewport => '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">' +
    (viewport === false ? '' : meta(viewport)) + head + '</head><body>' + body + '</body></html>';
const options = { head, body };
const cases = {
    default: renderDocument(options),
    baseline: old.renderDocument(options),
    duplicate: old.renderDocument({ ...options, head: meta(content) + head }),
    cover: renderDocument({ ...options, viewport: content }),
    nativeCover: native(content),
    omit: renderDocument({ ...options, viewport:false }),
    nativeOmit: native(false),
    custom: renderDocument({ ...options, viewport:false, head:meta(content) + head }),
    malformed: renderDocument({ ...options, viewport:'width=bogus, mystery=yes' }),
    nativeMalformed: native('width=bogus, mystery=yes'),
    hostile: renderDocument({ ...options, viewport:hostile })
};
assert.equal(cases.default, cases.baseline);
const server = createServer((req,res) => {
    res.setHeader('content-type','text/html; charset=utf-8');
    res.end(cases[req.url.slice(1)] ?? '');
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({executablePath,args:['--no-sandbox']});
const receipt = {};
try {
    for (const mobile of [true,false]) {
        const context = await browser.newContext({ viewport:{width:390,height:844}, isMobile:mobile, hasTouch:mobile, javaScriptEnabled:false });
        const page = await context.newPage();
        const result = {};
        for (const [name,html] of Object.entries(cases)) {
            await page.goto('http://127.0.0.1:'+server.address().port+'/'+name);
            result[name] = await page.evaluate(() => ({
                metas:[...document.querySelectorAll('meta[name=viewport]')].map(m=>m.content),
                first: [...document.head.children].slice(0,2).map(el=>el.tagName+':'+(el.getAttribute('name')||el.getAttribute('charset')||'')),
                width:document.documentElement.clientWidth, scale:visualViewport.scale,
                color:getComputedStyle(document.querySelector('main')).color,
                safeArea:getComputedStyle(document.querySelector('main')).paddingLeft,
                scripts:document.scripts.length
            }));
            assert.equal(result[name].scripts,0);
            result[name].bytes = Buffer.byteLength(html);
        }
        const pick = ({width,scale,color,safeArea}) => ({width,scale,color,safeArea});
        for (const [a,b] of [['default','baseline'],['cover','nativeCover'],['custom','nativeCover'],['omit','nativeOmit'],['malformed','nativeMalformed']]) assert.deepEqual(pick(result[a]),pick(result[b]));
        assert.deepEqual(result.cover.metas,[content]);
        assert.deepEqual(result.custom.metas,[content]);
        assert.equal(result.duplicate.metas.length,2);
        assert.deepEqual(result.omit.metas,[]);
        assert.equal(result.hostile.metas[0],hostile.replace('\r\n','\n').replace('\0','\uFFFD'));
        if(mobile) assert.ok(result.omit.width > result.cover.width);
        receipt[mobile?'mobile':'desktop'] = result;
        await context.close();
    }
    console.log(JSON.stringify({browser:browser.version(),node:process.version,receipt},null,2));
} finally { await browser.close(); await new Promise(resolve=>server.close(resolve)); }
