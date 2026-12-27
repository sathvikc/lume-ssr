import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [installed,tools,executablePath,mode='baseline']=process.argv.slice(2);
const api=await import(pathToFileURL(join(installed,'src/index.js')));
const {chromium}=await import(pathToFileURL(join(tools,'node_modules/playwright-core/index.mjs')));
const require=createRequire(join(tools,'package.json'));
const {h:ph}=require('preact'), {renderToString:preact}=require('preact-render-to-string');
const {h,raw,renderToString,renderToStream,renderSequence,htmlResponse,Suspense,enableA11yWarnings,disableA11yWarnings}=api;
const cases=[
    ['number',{tabindex:2}], ['string',{tabindex:'3'}], ['upper',{TABINDEX:4}], ['mixed',{tAbInDeX:5}],
    ['camel',{tabIndex:6}], ['prefix',{tabindex:'7more'}], ['exponent',{tabindex:'1e2'}], ['hex',{tabindex:'0x10'}],
    ['fraction',{tabindex:'0.5'}], ['leadingDot',{tabindex:'.5'}], ['infinity',{tabindex:'Infinity'}],
    ['true',{tabindex:true}], ['false',{tabindex:false}], ['null',{tabindex:null}],
    ['inherited',Object.create({tabindex:8})], ['hidden',Object.defineProperty({},'tabindex',{value:8})],
    ['duplicateZero',{tabindex:0,TABINDEX:8}], ['duplicatePositive',{TABINDEX:9,tabindex:0}],
    ['omittedFirst',{tabindex:false,TABINDEX:10}], ['nullFirst',{tabindex:null,tabIndex:11}],
    ['negative',{tabindex:-1}], ['negativeString',{tabindex:' -2'}], ['nbsp',{tabindex:'\u00a012'}],
    ['whitespace',{tabindex:'\r\n+12'}], ['verticalTab',{tabindex:'\u000b13'}], ['zero',{tabindex:0}],
    ['none',{}], ['max',{tabindex:'2147483647'}], ['large',{tabindex:'2147483648'}], ['duplicateEmpty',{tabindex:'',TABINDEX:13}]
];
const data='"><img src=x onerror=alert(1)> & note';
const factory=(name,props)=>{const output=Object.create(Object.getPrototypeOf(props),Object.getOwnPropertyDescriptors(props));
    Object.assign(output,{id:name,type:'button',title:data});return output;};
const button=(id,props)=>h('button',factory(id,props),id+' '+data);
const capture=fn=>{const warnings=[];enableA11yWarnings(w=>warnings.push(w));try{return {html:String(fn()),warnings};}finally{disableA11yWarnings();}};
const results=cases.map(([id,props])=>({id,disabled:String(button(id,props)),...capture(()=>button(id,props))}));
for(const x of results)assert.equal(x.html,x.disabled);
const checkDynamic=(kind,enabled)=>{
    let reads=0,props;
    if(kind==='getter')props={get tabindex(){return ++reads===1?0:4;}};
    else if(kind==='object')props={tabindex:{toString(){return ++reads===1?'0':'5';}}};
    else props={tabindex:Symbol('1')};
    const warnings=[];
    if(enabled)enableA11yWarnings(w=>warnings.push(w));
    try{return {html:String(button(kind,props)),reads,warnings};}
    catch(e){return {error:String(e),reads,warnings};}
    finally{disableA11yWarnings();}
};
const dynamic=['getter','object','symbol'].map(kind=>({kind,disabled:checkDynamic(kind,false),enabled:checkDynamic(kind,true)}));
const body=results.map(r=>r.html).join('');
const manual=cases.slice(0,5).map(([id,props])=>'<button id="'+id+'" type="button" tabindex="'+Object.values(props)[0]+'">'+id+'</button>').join('');
const peer=cases.slice(0,5).map(([id,props])=>preact(ph('button',{id,type:'button',...props},id))).join('');
const wrap=body=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Native focus order</title></head><body><main>'+body+'</main></body></html>';
const documents={renderer:wrap(body),manual:wrap(manual),preact:wrap(peer),
    dynamicDisabled:wrap(dynamic.map(x=>x.disabled.html??'').join('')),
    dynamicEnabled:wrap(dynamic.map(x=>x.enabled.html??'').join(''))};
const server=createServer((req,res)=>{
    res.setHeader('content-type','text/html; charset=utf-8');
    res.setHeader('content-security-policy',"default-src 'none'; script-src 'none'");
    res.end(documents[req.url.slice(1)]??'');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath,args:['--no-sandbox']});
const observations={};
try {
    for(const name of Object.keys(documents)){
        const context=await browser.newContext({javaScriptEnabled:false});
        const page=await context.newPage();
        await page.goto(origin+'/'+name);
        const values=await page.evaluate(()=>Array.from(document.querySelectorAll('button'),b=>({id:b.id,attribute:b.getAttribute('tabindex'),tabIndex:b.tabIndex,images:b.querySelectorAll('img').length})));
        const expected=values.filter(v=>v.tabIndex>0).sort((a,b)=>a.tabIndex-b.tabIndex).concat(values.filter(v=>v.tabIndex===0)).map(v=>v.id);
        const order=[];
        for(let i=0;i<expected.length;i++){await page.keyboard.press('Tab');order.push(await page.evaluate(()=>document.activeElement.id));}
        assert.deepEqual(order,expected);
        if(name==='renderer'){
            assert.ok(values.every(v=>v.images===0));
            const actual=await page.evaluate(()=>[...document.querySelectorAll('button')].every(b=>b.title==='"><img src=x onerror=alert(1)> & note'));
            assert.equal(actual,true);
        }
        observations[name]={values,order,bytes:Buffer.byteLength(documents[name])};
        await context.close();
    }
    assert.deepEqual(observations.manual.values,observations.preact.values);
    const diagnostics=observations.renderer.values.map((v,i)=>({id:v.id,parsed:v.tabIndex,warned:results[i].warnings.length>0}));
    if(mode==='candidate'){
        assert.ok(diagnostics.every(x=>x.warned===(x.parsed>0)));
        assert.ok(dynamic.every(x=>JSON.stringify(x.disabled)===JSON.stringify(x.enabled)));
        assert.deepEqual(observations.dynamicDisabled,observations.dynamicEnabled);
    } else {
        assert.equal(diagnostics.filter(x=>x.warned!==(x.parsed>0)).length,16);
        assert.equal(dynamic[0].enabled.reads,3);
        assert.equal(dynamic[1].enabled.reads,2);
        assert.match(dynamic[2].enabled.error,/Symbol/);
    }
    const collect=async fn=>{const warnings=[];enableA11yWarnings(w=>warnings.push(w));try{return {html:await fn(),warnings};}finally{disableA11yWarnings();}};
    const render=()=>h('main',null,cases.map(([id,props])=>button(id,props)));
    const sync=await collect(()=>renderToString(render));
    const resolved=await collect(()=>new Response(renderToStream(render,undefined,{progressive:false})).text());
    const ordered=await collect(()=>new Response(renderSequence(async function*(){for(const [id,p] of cases)yield button(id,p);},
        {before:()=>raw('<main>'),after:()=>raw('</main>')})).text());
    assert.deepEqual(sync,resolved);assert.deepEqual(sync,ordered);
    const progressive=await collect(()=>htmlResponse(()=>h('main',null,h(Suspense,{fallback:'Loading'},Promise.resolve().then(()=>cases.map(([id,p])=>button(id,p))))),{nonce:'fixture'}).text());
    assert.deepEqual(progressive.warnings,sync.warnings);
    assert.ok(progressive.html.includes('data-lume-chunk')&&progressive.html.includes('<script nonce="fixture">'));
    const hash=x=>createHash('sha256').update(x).digest('hex');
    const asyncWarnings={sync:sync.warnings.length,resolved:resolved.warnings.length,ordered:ordered.warnings.length,progressive:progressive.warnings.length,bytes:Buffer.byteLength(sync.html),digest:hash(sync.html),progressiveBytes:Buffer.byteLength(progressive.html),progressiveDigest:hash(progressive.html)};
    console.log(JSON.stringify({mode,node:process.version,browser:browser.version(),results,dynamic,observations,diagnostics,asyncWarnings},null,2));
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
