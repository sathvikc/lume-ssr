import {h, Fragment, renderToString} from 'lume-ssr';
const Required = ({key}: {key:string}) => <p>{key.toUpperCase()}</p>;
const Optional = ({key}: {key?:string}) => <p>{key ?? 'missing'}</p>;
const spread = {key:'spread'};
for (const [label, fn] of [
    ['explicit', () => <Required key="explicit"/>],
    ['spread', () => <Required {...spread}/>],
    ['spread-after', () => <Required {...spread} key="after"/>],
    ['optional', () => <Optional key="optional"/>],
    ['direct', () => renderToString(Required,{key:'direct'})]
] as const) {
    try { console.log(label, await renderToString(fn())); }
    catch(error) { console.log(label,String(error)); }
}
