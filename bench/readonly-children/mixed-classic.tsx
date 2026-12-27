/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
import {h,Fragment} from 'lume-ssr/jsx';
const Label=({title}:{title:string})=>h('label',null,title);
export const view=<><Label title="Classic"/><custom-element data-ok={true}/></>;
