import {h,createElement,renderToString} from 'lume-ssr';
const Indexed=({id}:{id:string;[name:string]:unknown})=>h('p',null,id);
const Optional=({id,key}:{id:string;key?:string;[name:string]:unknown})=>h('p',null,id,key??'');
const Required=({id,key}:{id:string;key:string;[name:string]:unknown})=>h('p',null,id,key);
const a=<Indexed id="ok"/>;
const b=<Optional id="ok" key="x"/>;
const c=createElement(Indexed,{id:'ok'});
const d=createElement(Optional,{id:'ok',key:'x'});
// @ts-expect-error missing id
createElement(Indexed,{});
// @ts-expect-error key required, including indexed
createElement(Required,{id:'ok',key:'x'});
// @ts-expect-error JSX required key
const wrong=<Required id="ok" key="x"/>;
console.log(await Promise.all([a,b,c,d].map(v=>renderToString(v))));
