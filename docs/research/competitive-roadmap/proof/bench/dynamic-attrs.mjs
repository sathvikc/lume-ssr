// Additional dynamic-attribute case; controlled entity decoding, not a general XSS test.
import assert from 'node:assert/strict';
if (process.env.NODE_ENV !== 'production') throw Error('Set NODE_ENV=production');
const names = { Lume:'lume-ssr', Kita:'@kitajs/html', JAR:'jsx-async-runtime', Hono:'hono/jsx', Preact:'preact', React:'react' };
const rows = Array.from({length:100}, (_,i) => 'Part <'+i+' & tea "sale" \'plain\' > &lt;literal&gt;');
const decode=s=>s.replace(/&(?:amp|lt|gt|quot|#\d+|#x[\da-f]+);/gi,m=>{
 const k=m.slice(1,-1).toLowerCase();return ({amp:'&',lt:'<',gt:'>',quot:'"'})[k]??String.fromCodePoint(k[1]==='x'?parseInt(k.slice(2),16):Number(k.slice(1)));
});
async function adapter(name) {
 const {jsx}=await import(names[name]+'/jsx-runtime');
 let render,escapeAttr=x=>x;
 switch(name){
 case 'Lume': render=(await import('lume-ssr')).renderToString; break;
 case 'Kita': render=x=>x; escapeAttr=(await import('@kitajs/html')).escapeHtml; break;
 case 'JAR': render=(await import('jsx-async-runtime')).jsxToString; break;
 case 'Hono': render=x=>x.toString(); break;
 case 'Preact': render=(await import('preact-render-to-string')).renderToString; break;
 case 'React': render=(await import('react-dom/server')).renderToStaticMarkup; break;
 }
 const Item=({s})=>jsx('li',{title:escapeAttr(s),children:s,...(name==='Kita'?{safe:true}:{})});
 return ()=>render(jsx('ul',{children:rows.map(s=>jsx(Item,{s}))}));
}
function validate(html,name){
 assert.equal(typeof html,'string',name);
 assert(html.startsWith('<ul>')&&html.endsWith('</ul>'),name);
 const pattern=/<li title="([^"]*)">([^<]*)<\/li>/g;
 const inner=html.slice(4,-5),parts=[...inner.matchAll(pattern)];
 assert.equal(parts.map(p=>p[0]).join(''),inner,name+' controlled markup shape');
 assert.equal(parts.length,rows.length,name);
 for(let i=0;i<rows.length;i++){assert.equal(decode(parts[i][1]),rows[i],name+' attribute');assert.equal(decode(parts[i][2]),rows[i],name+' child');}
}
const order=Object.keys(names),fns={},rates={},bytes={};
for(const n of order){fns[n]=await adapter(n);const out=fns[n]();validate(out,n);bytes[n]=Buffer.byteLength(out);rates[n]={samples:[]};}
let checksum=0;
function run(fn,count){
 const t=performance.now();for(let i=0;i<count;i++){const v=fn();checksum+=v.charCodeAt(v.length-1);}return Math.round(count*1000/(performance.now()-t));
}
const count=1200;
for(let round=0;round<3;round++){for(const n of order) run(fns[n],count);order.push(order.shift());}
for(let round=0;round<12;round++){for(const n of order) rates[n].samples.push(run(fns[n],count));order.push(order.shift());}
for(const r of Object.values(rates)){
 const s=r.samples.toSorted((a,b)=>a-b),mean=s.reduce((a,b)=>a+b)/s.length;
 r.median=(s[5]+s[6])/2;r.cvPct=+(Math.sqrt(s.reduce((sum,x)=>sum+(x-mean)**2,0)/s.length)/mean*100).toFixed(1);
}
console.log(JSON.stringify({node:process.version,v8:process.versions.v8,normalized:'100 list rows, dynamic title and escaped child, Kita escapeHtml(title) and safe:true inside timed path',bytes,rates,checksum},null,2));
