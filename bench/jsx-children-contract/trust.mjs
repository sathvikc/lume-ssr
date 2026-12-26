// Installed package trust-boundary verification. No untrusted HTML is served.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const [root, tools, chrome] = process.argv.slice(2);
const req = createRequire(join(root, 'package.json'));
const api = await import(pathToFileURL(req.resolve('lume-ssr')).href);
const { parseFragment } = await import(pathToFileURL(join(tools, 'node_modules/parse5/dist/index.js')).href);
const { chromium } = await import(pathToFileURL(join(tools, 'node_modules/playwright/index.mjs')).href);
const { h, Fragment, raw, renderToString, renderArray, renderDocument, renderToStream, htmlResponse, renderSequence, sequenceResponse, Suspense, use } = api;

const input = '<img src=x onerror=alert(1)> &copy; "sample" 🍵';
const extra = '<strong>literal</strong>';
const encoded = value => value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
const expected = encoded(input) + encoded(extra) + '<em id="trusted">trusted</em>';
const values = () => [input, Promise.resolve([extra, raw('<em id="trusted">trusted</em>')])];
const view = () => Fragment({ children: values() });
const safe = [];
async function record(label, output, fragment = expected) {
    const actual = await output;
    assert.equal(actual, fragment, label);
    const tree = parseFragment(actual);
    assert.deepEqual(tree.childNodes.map(n => n.nodeName), ['#text','em']);
    assert.equal(tree.childNodes[0].value, input + extra);
    assert.equal(tree.childNodes[1].childNodes[0].value, 'trusted');
    safe.push({label, bytes:Buffer.byteLength(actual),sha256:createHash('sha256').update(actual).digest('hex')});
}

await record('root', renderToString(view));
await record('root-array', renderToString([Fragment({children:input}), Promise.resolve(Fragment({children:[extra,raw('<em id="trusted">trusted</em>')]}))]));
await record('array', renderArray(values(), value => Fragment({children:value})));
await record('buffered-stream', new Response(renderToStream(view, {}, { progressive:false })).text());
await record('progressive-no-boundary-stream', new Response(renderToStream(view)).text());
await record('response', htmlResponse(view).text());
await record('response-buffered', htmlResponse(view,{progressive:false}).text());
await record('sequence', new Response(renderSequence(async function*(){yield* values();})).text());
await record('sequence-response', sequenceResponse(async function*(){yield input;}, {
    after:()=>[extra,raw('<em id="trusted">trusted</em>')]
}).text());

const document = await renderDocument({head:h('title',null,input),body:h('main',{ id:'result' },view())});
assert.match(document, /<title>&lt;img src=x onerror=alert\(1\)&gt; &amp;copy; &quot;sample&quot; 🍵<\/title>/);
assert.ok(document.includes('<main id="result">'+expected+'</main>'));

// Deliberately verify the legacy trusted-string contract without serving it.
assert.equal(renderToString(input), input);
assert.equal(await renderToString(async () => input), input);
assert.equal(await htmlResponse(input).text(),input);
assert.equal(await renderArray([input], value => value),input);
assert.equal(String(await renderToString(h('div',{dangerouslySetInnerHTML:{__html:'<em>trusted</em>'}}))),'<div><em>trusted</em></div>');
// Encoding isn't interpreted-value validation. Never navigate to these values.
assert.match(String(h('a',{href:'javascript:void(0)'},'link')), /href="javascript:void\(0\)"/);
assert.match(String(h('iframe',{srcdoc:input})), /srcdoc="&lt;img/);

const remove = use({name:'trust-fixture',element(tag,props,children){
    if (tag === 'section') return {props:{...props,title:input},children:[...children,input,raw('<em>trusted plugin</em>')]};
}});
try {
    assert.equal(await renderToString(h('section',null,extra)),
        '<section title="'+encoded(input)+'">'+encoded(extra)+encoded(input)+'<em>trusted plugin</em></section>');
} finally {remove();}

const reason = new Error('controlled failure');
await assert.rejects(htmlResponse(()=>Fragment({children:Promise.reject(reason)})).text(), error=>error===reason);
await assert.rejects(renderDocument({body:Fragment({children:Promise.reject(reason)})}), error=>error===reason);
const abort = new AbortController();
abort.abort(reason);
const notCalled = () => assert.fail('pre-aborted work executed');
await assert.rejects(htmlResponse(notCalled,{signal:abort.signal}).text(), error=>error===reason);
await assert.rejects(sequenceResponse(notCalled,{signal:abort.signal}).text(), error=>error===reason);
await sequenceResponse(notCalled).body.cancel(reason);

// A registered Suspense fallback and recovery remain child-escaped. Validate
// exact encoded content/marker structure without executing generated scripts.
const previous = console.error;
console.error = () => {};
try {
    const progressive = await htmlResponse(() => Fragment({children:[input,
        h(Suspense, { fallback:extra, onError: () => input }, Promise.reject(reason))]})).text();
    assert.ok(progressive.startsWith(encoded(input)));
    assert.ok(progressive.includes(encoded(extra)));
    assert.ok(progressive.includes('<template data-lume-chunk="0">'+encoded(input)+'</template>'));
    assert.ok(!progressive.includes('<img src=x'));
} finally {console.error = previous;}

const server = createServer((request,response)=>{
    response.writeHead(200,{'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; script-src 'none'",'cache-control':'no-store'});
    response.end(document);
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
let browser;
try {
    browser = await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    const context=await browser.newContext({javaScriptEnabled:false});
    const page=await context.newPage();
    await page.goto('http://127.0.0.1:'+server.address().port);
    assert.equal(await page.title(),input);
    assert.equal(await page.locator('#result').textContent(),input+extra+'trusted');
    assert.equal(await page.locator('#trusted').innerText(),'trusted');
    assert.equal(await page.locator('img,script,[onerror]').count(),0);
    console.log(JSON.stringify({node:process.version,browser:browser.version(),safe,documentBytes:Buffer.byteLength(document),legacyTrustedRootPreserved:true,pluginEscaping:true,abortAndError:true,progressiveChildEscaping:true,js:false},null,2));
    await context.close();
} finally {
    await browser?.close();
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
}
