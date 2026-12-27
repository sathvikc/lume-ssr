import {h,Fragment,type Child} from 'lume-ssr';
type ArrayThenable=readonly string[] & PromiseLike<string>;
const Row=({children}:{children:[ArrayThenable,string]})=><p>{children.length}</p>;
declare const exotic:ArrayThenable;
// @ts-expect-error An array remains flattened even if structurally thenable.
const wrong=<Row>{Object.freeze([exotic,'one'] as const)}</Row>;
void wrong;
