import type {Child,SafeString} from 'lume-ssr';
declare const value:Awaited<Child>;
// Existing read-side assignment assumed every array-valued child is mutable.
const old:string|number|boolean|null|undefined|SafeString|Child[]=value;
void old;
