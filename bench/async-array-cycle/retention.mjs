import {pathToFileURL} from 'node:url';
const {h,renderToStream}=await import(pathToFileURL(process.argv[2]));
const never=new Promise(()=>{}),refs=[];
const turn=()=>new Promise(r=>setImmediate(r));
async function check(mode){
    const array=[never,h('p',null,'Some data')];
    refs.push([mode,new WeakRef(array)]);
    const promise=Promise.resolve(array);
    const reader=renderToStream(()=>mode==='root'?promise:h('main',null,promise),{},{progressive:false}).getReader();
    const pending=reader.read();
    await turn();await reader.cancel();await pending;
}
await check('root');await check('child');
for(let i=0;i<10;i++){await turn();global.gc();}
console.log(JSON.stringify(refs.map(([mode,ref])=>[mode,!!ref.deref()])));
if(!(never instanceof Promise))throw Error('never must remain rooted');
