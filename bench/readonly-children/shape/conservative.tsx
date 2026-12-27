import {h,Fragment,type Component} from 'lume-ssr';
const Mixed=({children}:{children:(string|string[])[]})=><p>{children.length}</p>;
const Filtered=({children}:{children:(string|null|boolean|undefined)[]})=><p>{children.length}</p>;
const Variadic=({children}:{children:[string,null,...string[]]})=><p>{children.length}</p>;
const OptionalRest=({children}:{children:[string?,...number[]]})=><p>{children.length}</p>;
const TwoOptional=({children}:{children:[string,string?,number?]})=><p>{children.length}</p>;
const UnknownTuple=({children}:{children:[unknown,string]})=><p>{children.length}</p>;
const AnyTuple=({children}:{children:[any,string]})=><p>{children.length}</p>;
const Never=({children}:{children:never[]})=><p>{children.length}</p>;
const Annotated:Component<{children:[string,true,string]}>=({children})=><p>{children.length}</p>;
// @ts-expect-error New readonly input is not a stable compatible shape.
const a=<Mixed>{Object.freeze([['one'],'two'] as const)}</Mixed>;
// @ts-expect-error New readonly input is not a stable compatible shape.
const b=<Filtered>{Object.freeze(['one',null,true,undefined] as const)}</Filtered>;
// @ts-expect-error New readonly input is not a stable compatible shape.
const c=<Variadic>{Object.freeze(['one',null,'two'] as const)}</Variadic>;
// @ts-expect-error New readonly input is not a stable compatible shape.
const d=<OptionalRest>{Object.freeze([undefined,1] as const)}</OptionalRest>;
// @ts-expect-error New readonly input is not a stable compatible shape.
const e=<TwoOptional>{Object.freeze(['one',undefined,2] as const)}</TwoOptional>;
// @ts-expect-error New readonly input is not a stable compatible shape.
const f=<UnknownTuple>{Object.freeze([['one'],'two'] as const)}</UnknownTuple>;
// @ts-expect-error New readonly input is not a stable compatible shape.
const g=<AnyTuple>{Object.freeze([['one'],'two'] as const)}</AnyTuple>;
// @ts-expect-error New readonly input is not a stable compatible shape.
const i=<Never>{Object.freeze(['one'] as const)}</Never>;
// @ts-expect-error New readonly input is not a stable compatible shape.
const j=<Annotated>{Object.freeze(['one',true,'two'] as const)}</Annotated>;
void [a,b,c,d,e,f,g,i,j];
