import {h,Fragment,renderToString,type Component} from 'lume-ssr';
const Strings=({children}:{children:string[]})=><p>{children.join(',')}</p>;
const Pair=({children}:{children:[string,string]})=><p>{children.join(',')}</p>;
const Optional=({children}:{children:[string,string?]})=><p>{children.join(',')}</p>;
const Variadic=({children}:{children:[string,string,...string[]]})=><p>{children.join(',')}</p>;
const Broad:Component<{}>=({children=[]})=><p>{children}</p>;
const Unknown=({children}:{children:unknown[]})=><p>{children.length}</p>;
const Any=({children}:{children:any[]})=><p>{children.length}</p>;
const Never=({children}:{children:never[]})=><p>{children.length}</p>;
const nested=Object.freeze(['<one>',Object.freeze([null,false,Promise.resolve('&')])] as const);
const cases=[
 <Strings>{Object.freeze(['one','two'] as const)}</Strings>,
 <Pair>{Object.freeze(['one','two'] as const)}</Pair>,
 <Optional>{Object.freeze(['one'] as const)}</Optional>,
 <Optional>{Object.freeze(['one','two'] as const)}</Optional>,
 <Variadic>{Object.freeze(['one','two','three'] as const)}</Variadic>,
 <Broad>{nested}</Broad>,
 <Broad>{Promise.resolve(nested)}</Broad>,
 <Unknown>{nested}</Unknown>,
 <Any>{nested}</Any>,
 <Never>{Object.freeze([] as const)}</Never>
];
const expected=['<p>one,two</p>','<p>one,two</p>','<p>one</p>','<p>one,two</p>','<p>one,two,three</p>',
 '<p>&lt;one&gt;&amp;</p>','<p>&lt;one&gt;&amp;</p>','<p>2</p>','<p>2</p>','<p>0</p>'];
for(let i=0;i<cases.length;i++)if(await renderToString(cases[i])!==expected[i])throw Error('case '+i);
console.log(JSON.stringify(expected));
// Historical mutable branches: compile only, never execute the unsafe shape.
function oldMutable(){
 const Nested=({children}:{children:string[][]})=><p>{children.length}</p>;
 const Null=({children}:{children:[string,null,string]})=><p>{children.length}</p>;
 const Bool=({children}:{children:[string,true,string]})=><p>{children.length}</p>;
 const Undef=({children}:{children:[string,undefined,string]})=><p>{children.length}</p>;
 const a=<Nested>{[['one'],['two']]}</Nested>;
 const b=<Null>{['one',null,'two']}</Null>;
 const c=<Bool>{['one',true,'two']}</Bool>;
 const d=<Undef>{['one',undefined,'two']}</Undef>;
 void [a,b,c,d];
}
void oldMutable;
