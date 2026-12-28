import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { h, raw, renderDocument, use, enableA11yWarnings, disableA11yWarnings } from 'lume-ssr';

const output=process.argv[2];
mkdirSync(output,{recursive:true});
let reads=0,writes=0,unusedReads=0;
const v=(name,value)=>[name,{value,enumerable:true}];
const s=name=>[name,{enumerable:true,set(){writes++}}];
const g=(name,value)=>[name,{enumerable:true,get(){reads++;return value}}];
const unused=name=>[name,{enumerable:false,get(){unusedReads++;throw Error('unused getter')}}];
const definitions=(id,entries)=>Object.defineProperties({id},Object.fromEntries(entries));
const cases=[
    ['alt-missing','img',[],'alt'],
    ['alt-setter','img',[s('ALT')],'alt'],
    ['alt-setter-null','img',[s('ALT'),v('alt',null)],'alt'],
    ['alt-setter-decorative','img',[s('ALT'),v('alt','')],null],
    ['alt-setter-named','img',[s('ALT'),v('alt','Stock photo')],null],
    ['alt-getter-unknown','img',[g('ALT',undefined)],null],
    ['alt-getter-returned','img',[g('ALT','Stock photo')],null],
    ['alt-first-decorative','img',[v('alt',''),s('ALT')],null],
    ['alt-nonenumerable','img',[unused('alt')],'alt'],
    ['href-missing','a',[],'href'],
    ['href-setter','a',[s('HREF')],'href'],
    ['href-setter-null','a',[s('HREF'),v('href',null)],'href'],
    ['href-setter-valid','a',[s('HREF'),v('href','#start')],null],
    ['href-empty','a',[v('href','')],null],
    ['href-getter-unknown','a',[g('HREF',undefined)],null],
    ['href-first-valid','a',[v('href','#start'),s('HREF')],null],
    ['tab-positive','div',[v('tabindex',2)],'tabindex'],
    ['tab-setter-positive','div',[s('TABINDEX'),v('tabindex',4)],'tabindex'],
    ['tab-setter-omit-positive','div',[s('TABINDEX'),v('TabIndex',null),v('tabindex',5)],'tabindex'],
    ['tab-setter-negative','div',[s('TABINDEX'),v('tabindex',-1)],null],
    ['tab-setter-only','div',[s('TABINDEX')],null],
    ['tab-getter-unknown','div',[g('TABINDEX',undefined),v('tabindex',6)],null],
    ['tab-first-positive','div',[v('tabindex',3),s('TABINDEX')],'tabindex'],
    ['tab-first-negative','div',[v('tabindex',-1),v('TABINDEX',7)],null],
    ['click-direct','span',[v('onclick','return true')],'click'],
    ['click-setter-string','span',[s('ONCLICK'),v('onclick','return true')],'click'],
    ['click-setter-omit-string','span',[v('OnClick',null),s('ONCLICK'),v('onclick','return true')],'click'],
    ['click-setter-function','span',[s('ONCLICK'),v('onclick',()=>{})],null],
    ['click-setter-only','span',[s('ONCLICK')],null],
    ['click-getter-unknown','span',[g('ONCLICK',undefined),v('onclick','return true')],null],
    ['click-first-string','span',[v('onclick','return true'),s('ONCLICK')],'click'],
    ['lang-setter','html',[s('LANG')],'lang'],
    ['lang-setter-later','html',[s('LANG'),v('lang','en')],null],
    ['lang-getter-unknown','html',[g('LANG',undefined)],null],
    ['iframe-setter','iframe',[s('TITLE')],'title'],
    ['iframe-setter-later','iframe',[s('TITLE'),v('title','Report')],null],
    ['iframe-getter-unknown','iframe',[g('TITLE',undefined)],null],
    ['plugin-alt','img',[],'alt']
];
const pixel='data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2220%22%20height%3D%2220%22%3E%3Crect%20width%3D%2220%22%20height%3D%2220%22%2F%3E%3C%2Fsvg%3E';
function render(id,tag,entries){
    const props=definitions(id,entries);
    if(tag==='img')props.src=pixel;
    if(tag==='iframe')props.srcdoc='<p>Report</p>';
    return String(h(tag,props,tag==='img'?'':id));
}
const unregister=use({name:'fixture-transform',element(tag,props){
    if(tag==='img'&&props?.id==='plugin-alt'){
        const next=definitions(props.id,[s('ALT')]);
        next.src=props.src;
        return {props:next};
    }
}});
const warnings=[];
enableA11yWarnings(message=>warnings.push(message));
function kind(message){
    if(message.includes('<img>'))return'alt';
    if(message.includes('<a>'))return'href';
    if(message.includes('Positive tabindex'))return'tabindex';
    if(message.includes('Click handler'))return'click';
    if(message.includes('<html>'))return'lang';
    if(message.includes('<iframe>'))return'title';
    return message;
}
const rows=cases.map(([id,tag,entries,expected])=>{
    const before=warnings.length;
    const html=render(id,tag,entries);
    return {id,tag,expected,warnings:warnings.slice(before).map(kind),html};
});
disableA11yWarnings();
const ordinary=cases.map(([id,tag,entries])=>render(id,tag,entries));
assert(rows.every((row,i)=>row.html===ordinary[i]));
const report=renderDocument({
    head:[h('title',null,'Setter-only accessors'),h('meta',{'http-equiv':'Content-Security-Policy',content:"default-src 'none'; img-src data:; script-src 'none'"})],
    body:h('main',null,h('button',{id:'start'},'Start'),...rows.filter(row=>row.tag!=='html').map(row=>h('section',null,h('h2',null,row.id),raw(row.html))))
});
unregister();
writeFileSync(join(output,'report.html'),report);
writeFileSync(join(output,'server.json'),JSON.stringify({rows,reads,writes,unusedReads,markupIdentical:true},null,2)+'\n');
console.log(JSON.stringify({total:rows.length,misses:rows.filter(row=>JSON.stringify(row.warnings)!==JSON.stringify(row.expected?[row.expected]:[])).map(row=>row.id),reads,writes,unusedReads},null,2));
