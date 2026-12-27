import {h,Fragment,Suspense,sequenceResponse,renderChildren,type Child,type Component} from 'lume-ssr';
const Strings=({children}:{children:string[]})=><p>{children.join(',')}</p>;
const Pair=({children}:{children:[string,string]})=><p>{children.join(',')}</p>;
const Nested=({children}:{children:string[][]})=><p>{children.map(row=>row.join(',')).join(';')}</p>;
const Scalar=({children}:{children:string})=><p>{children}</p>;
const Union=(props:{mode:'text';children:readonly string[]}|{mode:'number';children:readonly number[]})=><p>{props.children.join(',')}</p>;
const Async:Component<{title:string}>=async({title,children=[]})=><p>{title}{children}</p>;
function List<T>({items,render}:{items:readonly T[];render:(item:T)=>Child}){return <ul>{items.map(x=>render(x))}</ul>;}
function invalid(){
    // @ts-expect-error Unsupported plain object is not a child, even readonly.
    const object:Child=Object.freeze([{name:'data'}]);
    // @ts-expect-error Unsupported function is not a child.
    const fn:Child=Object.freeze([()=>'<b>x</b>']);
    // @ts-expect-error Promise of unsupported data is not a child.
    const asyncObject:Child=Promise.resolve(Object.freeze([{name:'data'}]));
    // @ts-expect-error Narrow scalar type preserved.
    const wrong=<Strings>{Object.freeze([1,2] as const)}</Strings>;
    // @ts-expect-error Required children cannot be omitted.
    const missing=<Strings />;
    // @ts-expect-error Fixed tuple still requires two children.
    const short=<Pair>{Object.freeze(['one'] as const)}</Pair>;
    // @ts-expect-error Fixed tuple still rejects wrong member.
    const pairWrong=<Pair>{Object.freeze(['one',2] as const)}</Pair>;
    // @ts-expect-error Flat array is not one nested child.
    const nested=<Nested>{Object.freeze(['one'] as const)}</Nested>;
    // @ts-expect-error JSX components cannot receive scalar-only children.
    const scalar=<Scalar>one</Scalar>;
    // @ts-expect-error Discriminant is still correlated with children.
    const union=<Union mode="number">{Object.freeze(['one'] as const)}</Union>;
    // @ts-expect-error Required normal prop is still required.
    const title=<Async>{Object.freeze(['one'] as const)}</Async>;
    // @ts-expect-error Numeric callback is incompatible with string data.
    const list=<List items={Object.freeze(['one'] as const)} render={(n:number)=><li>{n}</li>} />;
    // @ts-expect-error Ordered non-child source still requires mapper.
    sequenceResponse(async function*(){yield Object.freeze([{name:'data'}]);});
    // @ts-expect-error Direct child list still refuses unsupported objects.
    renderChildren(Object.freeze([{name:'data'}]));
    // @ts-expect-error Native value type remains checked.
    const attr=<input value={{name:'data'}} />;
    void [object,fn,asyncObject,wrong,missing,short,pairWrong,nested,scalar,union,title,list,attr];
}
void invalid;
