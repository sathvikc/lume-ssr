import type {Child,SafeString} from 'lume-ssr';
declare const value:Awaited<Child>;
const readable:string|number|boolean|null|undefined|SafeString|readonly Child[]=value;
void readable;
