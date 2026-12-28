import { h, renderDocument, enableA11yWarnings, disableA11yWarnings } from 'lume-ssr';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const output=process.argv[2];
if (!output) throw Error('Provide output directory');
mkdirSync(output,{recursive:true});
const warn = [];
let getterReads = 0, conversions = 0, unusedGetterReads = 0;
const named = Object.create({title:'Inherited description'});
const setterOnly = Object.defineProperty({}, 'title', {enumerable:true, set(_){}});
const stateful = Object.defineProperty({}, 'title', {enumerable:true, get(){getterReads++; return '';}});
const omitted = Object.defineProperty({}, 'title', {enumerable:false, get(){unusedGetterReads++; return 'Invisible';}});
const cases = [
 ['missing', {}],
 ['empty', {title:''}],
 ['ascii-space', {title:' \t\n\r\f'}],
 ['bare', {title:true}],
 ['false', {title:false}],
 ['null', {title:null}],
 ['named', {title:'Stock report'}],
 ['duplicate-first-empty', {TITLE:'',title:'Stock report'}],
 ['duplicate-first-omitted', {TITLE:null,title:'Stock report'}],
 ['duplicate-first-named', {TITLE:'Stock report',title:''}],
 ['inherited', named],
 ['setter-only', setterOnly],
 ['getter-unknown', stateful],
 ['non-enumerable', omitted],
 ['coercion-unknown', {title:{toString(){conversions++; return '';}}}],
 ['aria-label-only', {'aria-label':'Stock report'}],
 ['aria-labelledby-only', {'aria-labelledby':'report-name'}],
 ['labelledby-missing', {title:'','aria-labelledby':'not-present'}],
 ['aria-empty-with-title', {title:'Stock report','aria-label':''}],
 ['nbsp', {title:'\u00a0'}],
 ['zero-width', {title:'\u200b'}],
 ['numeric', {title:0}],
 ['line-separator', {title:'\u2028'}]
];
function frame(id, props) {
    // Copy descriptors to avoid evaluating accessors before h() sees them.
    const p = Object.assign(Object.create(Object.getPrototypeOf(props)), {id, srcdoc:'<!doctype html><title>Nested document</title><p>Fixture</p>',width:300,height:40});
    Object.defineProperties(p,Object.getOwnPropertyDescriptors(props));
    return h('iframe',p);
}
enableA11yWarnings(message=>warn.push(message));
const frames = cases.map(([id, props])=>{
    const previous = warn.length;
    const value = frame(id,props);
    return {id, warned:warn.length > previous, html:String(value)};
});
disableA11yWarnings();
const normal = cases.map(([id, props])=>String(frame(id,props)));
if (!normal.every((html,i)=>html===frames[i].html)) throw Error('Warnings altered markup');
const {raw}=await import('lume-ssr');
writeFileSync(join(output,'report.html'), renderDocument({head:h('title',null,'Iframe title study'),body:h('main',null,h('h1',{id:'report-name'},'Stock report'),...frames.map(f=>h('section',null,h('h2',null,f.id),raw(f.html))))}));
writeFileSync(join(output,'server-receipt.json'),JSON.stringify({frames,getterReads,conversions,unusedGetterReads,markupIdentical:true},null,2)+'\n');
