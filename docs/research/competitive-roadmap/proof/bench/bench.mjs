// Run NODE_ENV=production node bench.mjs. No HTTP, compiler, imports or timers in render path.
import assert from 'node:assert/strict';
import { cpus, release } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
if (process.env.NODE_ENV !== 'production') throw Error('Set NODE_ENV=production');
const names = { Lume:'lume-ssr', Kita:'@kitajs/html', JAR:'jsx-async-runtime',
  Hono:'hono/jsx', Preact:'preact', React:'react' };
const rows = Array.from({length:100}, (_,i) => 'Part <' + i + ' & tea');
const text = 'Tea & coffee < sale';
const escaped = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;');
const expected = { text:'<p title="cart">'+escaped(text)+'</p>',
  list:'<ul>'+rows.map(s=>'<li>'+escaped(s)+'</li>').join('')+'</ul>',
  async:'<div><p title="cart">'+escaped(text)+'</p></div>' };
async function adapter(name) {
  const { jsx } = await import(names[name]+'/jsx-runtime');
  let sync, asyncRender;
  switch(name) {
    case 'Lume': sync=(await import('lume-ssr')).renderToString; break;
    case 'Kita': sync=x=>x; break;
    case 'Hono': sync=x=>x.toString(); break;
    case 'JAR': sync=(await import('jsx-async-runtime')).jsxToString; break;
    case 'Preact': ({renderToString:sync,renderToStringAsync:asyncRender}=await import('preact-render-to-string')); break;
    case 'React': sync=(await import('react-dom/server')).renderToStaticMarkup; break;
  }
  asyncRender ??= sync;
  const para = name==='Kita' ? s=>jsx('p',{safe:true,title:'cart',children:s})
                              : s=>jsx('p',{title:'cart',children:s});
  const Item = name==='Kita' ? ({s})=>jsx('li',{safe:true,children:s})
                              : ({s})=>jsx('li',{children:s});
  const Later = async ({s}) => para(await Promise.resolve(s));
  return {
    text:()=>sync(para(text)),
    list:()=>sync(jsx('ul',{children:rows.map(s=>jsx(Item,{s}))})),
    async:()=>asyncRender(jsx('div',{children:jsx(Later,{s:text})}))
  };
}
let checksum=0;
async function run(fn,n,asyncCase) {
  const begin=performance.now();
  for(let i=0;i<n;i++) {
    const value=asyncCase ? await fn() : fn();
    checksum+=value.charCodeAt(value.length-1);
  }
  return n*1000/(performance.now()-begin);
}
if(process.argv[2]) {
  const fn=(await adapter(process.argv[2])).list;
  await run(fn,10000,false);
  global.gc();
  console.log(JSON.stringify({maxRSSKiB:process.resourceUsage().maxRSS,heapUsed:process.memoryUsage().heapUsed}));
} else {
  const result={node:process.version,v8:process.versions.v8,arch:process.arch,kernel:release(),
    cpu:cpus()[0].model,outputs:{},rates:{},memory:{}};
  const adapters={};
  for (const name of Object.keys(names)) adapters[name]=await adapter(name);
  result.excludedPreactDirectAsync=String(await adapters.Preact.async());
  for(const [kind,count] of Object.entries({text:150000,list:1800,async:25000})) {
    const order=Object.keys(names).filter(n=>kind!=='async'||!['Preact','React'].includes(n));
    const rates=result.rates[kind]={};
    result.outputs[kind]=Buffer.byteLength(expected[kind]);
    for(const n of order){
      const fn=adapters[n][kind],out=fn();
      if(kind!=='async') assert.equal(typeof out,'string',n);
      assert.equal(String(await out),expected[kind],n+' '+kind);
      for(let i=0;i<2;i++) await run(fn,count,kind==='async');
      rates[n]={samples:[]};
    }
    for(let round=0;round<12;round++){
      for(const n of order) rates[n].samples.push(Math.round(await run(adapters[n][kind],count,kind==='async')));
      order.push(order.shift());
    }
    for(const r of Object.values(rates)){
      const s=r.samples.toSorted((a,b)=>a-b),avg=s.reduce((a,b)=>a+b)/s.length;
      r.median=(s[5]+s[6])/2;
      r.cvPct=+(Math.sqrt(s.reduce((v,x)=>v+(x-avg)**2,0)/s.length)/avg*100).toFixed(1);
    }
  }
  for(const n of Object.keys(names)){
    result.memory[n]=[];
    for(let i=0;i<3;i++){
      const p=spawnSync(process.execPath,['--expose-gc',fileURLToPath(import.meta.url),n],{encoding:'utf8'});
      if(p.status!==0) throw Error(p.stderr);
      result.memory[n].push(JSON.parse(p.stdout));
    }
  }
  console.log(JSON.stringify({...result,checksum},null,2));
}
