import {h,Fragment,type Component} from 'lume-ssr';
const Optional:Component<{children:[string,string?]}>=({children})=><p>{children.join(',')}</p>;
const one=<Optional>{Object.freeze(['one'] as const)}</Optional>;
const two=<Optional>{Object.freeze(['one','two'] as const)}</Optional>;
void [one,two];
