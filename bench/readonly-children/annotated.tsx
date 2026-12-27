import {h,Fragment,renderToString,type Component} from 'lume-ssr';
const Pair:Component<{children:[string,string]}>=({children})=><p>{children.join(',')}</p>;
const List:Component<{children:string[]}>=({children})=><p>{children.join(',')}</p>;
const Variadic:Component<{children:[string,string,...string[]]}>=({children})=><p>{children.join(',')}</p>;
const labels=Object.freeze(['one','two'] as const);
const cases=[
    <Pair>{labels}</Pair>,
    <List>{labels}</List>,
    <Variadic>{labels}</Variadic>,
    <Pair {...{children:labels}} key="pair"/>,
    <List {...{children:labels}} key="list"/>
];
for(const child of cases)if(await renderToString(child)!=='<p>one,two</p>')throw Error('Readonly annotated children');
function invalid(){
    // @ts-expect-error Readonly fixed tuples retain their declared length.
    const short=<Pair>{['one'] as const}</Pair>;
    // @ts-expect-error Extra tuple member is not accepted.
    const extra=<Pair>{['one','two','three'] as const}</Pair>;
    // @ts-expect-error Required variadic prefix still requires two.
    const variadic=<Variadic>{['one'] as const}</Variadic>;
    // @ts-expect-error Annotated mutable string array retains its member type.
    const wrong=<List>{[1,'two'] as const}</List>;
    void [short,extra,variadic,wrong];
}
void invalid;
