import {h,Fragment,type Component} from 'lume-ssr';
const Nested=({children}:{children:string[][]})=><p>{children.map(row=>row.join(',')).join(';')}</p>;
const NullSlot=({children}:{children:[string,null,string]})=><p>{children[2].toUpperCase()}</p>;
const BooleanSlot=({children}:{children:[string,true,string]})=><p>{children[2].toUpperCase()}</p>;
const UndefinedSlot=({children}:{children:[string,undefined,string]})=><p>{children[2].toUpperCase()}</p>;
const Annotated:Component<{children:[string,null,string]}>=({children})=><p>{children[2].toUpperCase()}</p>;
const AnnotatedNested:Component<{children:string[][]}>=({children})=><p>{children[1].join(',')}</p>;
const list=Object.freeze([['one'],['two']]);
const cases=[
    // @ts-expect-error Readonly input would lose shape during normalization.
    ()=> <Nested>{list}</Nested>,
    // @ts-expect-error Readonly input would lose shape during normalization.
    ()=> <NullSlot>{Object.freeze(['one',null,'two'] as const)}</NullSlot>,
    // @ts-expect-error Readonly input would lose shape during normalization.
    ()=> <BooleanSlot>{Object.freeze(['one',true,'two'] as const)}</BooleanSlot>,
    // @ts-expect-error Readonly input would lose shape during normalization.
    ()=> <UndefinedSlot>{Object.freeze(['one',undefined,'two'] as const)}</UndefinedSlot>,
    // @ts-expect-error Readonly input would lose shape during normalization.
    ()=> <Annotated>{Object.freeze(['one',null,'two'] as const)}</Annotated>,
    // @ts-expect-error Readonly input would lose shape during normalization.
    ()=> <AnnotatedNested>{list}</AnnotatedNested>
];
for(const make of cases){
    try{make();throw Error('unexpected render');}catch(error){if(!(error instanceof TypeError))throw error;}
}
console.log(JSON.stringify({typeErrors:cases.length}));
