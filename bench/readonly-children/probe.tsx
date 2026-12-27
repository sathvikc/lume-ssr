import {h,Fragment,Suspense,renderChildren,renderToString,htmlResponse,sequenceResponse,raw,
    type Child,type Component,type SequenceResponseOptions} from 'lume-ssr';

const input='Tea & <coffee>';
const immutable=Object.freeze([input,<b>fixed</b>,Object.freeze([null,false,Promise.resolve(' &copy;')])] as const);
const delayed=Promise.resolve(immutable);
const declared:Child=immutable;
const declaredAsync:Child=delayed;

const AsyncPanel:Component<{title:string}>=async({title,children=[]})=>{
    await Promise.resolve();
    // The JSX factory supplies a fresh mutable normalized array. The original
    // readonly container and nested array remain frozen and unmodified.
    children.push('!');
    return <section title={title}>{children}</section>;
};
function List<T>({items,render}:{items:readonly T[];render:(item:T)=>Child}){
    return <ul>{items.map(item=>render(item))}</ul>;
}
const rows=Object.freeze([{id:1,name:input},{id:2,name:'Milk'}] as const);
const labels=Object.freeze(['one','two'] as const);
const Strings=({children}:{children:string[]})=><p>{children.join(',')}</p>;
const Pair=({children}:{children:[string,string]})=><p>{children.join(',')}</p>;
const Union=(props:{mode:'text';children:readonly string[]}|{mode:'number';children:readonly number[]})=><p>{props.children.join(',')}</p>;

const expected='Tea &amp; &lt;coffee&gt;<b>fixed</b> &amp;copy;';
const cases=[
    <main>{immutable}</main>,
    <main>{delayed}</main>,
    h('main',null,immutable),
    h('main',{children:immutable}),
    <Fragment>{immutable}</Fragment>,
    <Suspense fallback={immutable}>{delayed}</Suspense>,
    <AsyncPanel title="immutable">{immutable}</AsyncPanel>,
    <AsyncPanel title="deferred">{delayed}</AsyncPanel>,
    <List items={rows} render={row=>Object.freeze([<li>{row.id}: {row.name}</li>,<li>next</li>] as const)} />,
    <Strings>{labels}</Strings>,
    <Pair>{labels}</Pair>,
    <Union mode="text">{labels}</Union>,
    <Union mode="number">{Object.freeze([1,2] as const)}</Union>
];
const outputs=[
    '<main>'+expected+'</main>','<main>'+expected+'</main>','<main>'+expected+'</main>','<main>'+expected+'</main>',
    expected,expected,'<section title="immutable">'+expected+'!</section>','<section title="deferred">'+expected+'!</section>',
    '<ul><li>1: Tea &amp; &lt;coffee&gt;</li><li>next</li><li>2: Milk</li><li>next</li></ul>',
    '<p>one,two</p>','<p>one,two</p>','<p>one,two</p>','<p>1,2</p>'
];
for(let i=0;i<cases.length;i++){
    const actual=await renderToString(cases[i]);
    if(actual!==outputs[i])throw Error('case '+i+': '+actual);
}
if(await renderChildren(immutable)!==expected)throw Error('readonly helper');
const response=htmlResponse(async()=>h('main',null,declaredAsync),{progressive:false});
if(await response.text()!=='<main>'+expected+'</main>')throw Error('resolved response');
const sequence=sequenceResponse(async function*(){yield immutable;yield delayed;});
if(await sequence.text()!==expected+expected)throw Error('ordered child source');
const options:SequenceResponseOptions<number>={before:()=>immutable,render:()=>delayed,after:()=>Object.freeze([raw('<i>done</i>')] as const)};
if(await sequenceResponse(async function*(){yield 1;},options).text()!==expected+expected+'<i>done</i>')throw Error('ordered callbacks');
if(!Object.isFrozen(immutable)||immutable.length!==3||!Object.isFrozen(immutable[2])||immutable[2].length!==3)throw Error('mutation');
console.log(JSON.stringify({cases:outputs,helper:expected,resolved:'<main>'+expected+'</main>',ordered:expected+expected,callbacks:expected+expected+'<i>done</i>'}));
