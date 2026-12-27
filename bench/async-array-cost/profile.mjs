import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const {h,renderToString}=await import(pathToFileURL(process.argv[2]));
const grouped=process.argv[3]==='grouped';
const count=Number(process.argv[4]||8000);
async function page(){
    const shared=[h('tr',null,h('th',null,'Subtotal'),h('td',null,'Ready & safe'))];
    const groups=Array.from({length:12},(_,group)=>{
        const rows=[...Array.from({length:8},(_,row)=>h('tr',null,
            h('td',null,'Item <'+(group*8+row)+'>'),h('td',null,group*8+row))),grouped?Promise.resolve(shared):shared];
        return grouped?Promise.resolve(rows):rows;
    });
    return await renderToString(h('main',null,h('h1',null,'Inventory report'),
        h('table',null,h('tbody',null,groups))));
}
const expected=await page();
let result;
for(let i=0;i<count;i++)result=await page();
if(result!==expected)throw Error('changed HTML');
console.log(JSON.stringify({node:process.version,grouped,count,bytes:Buffer.byteLength(result),sha256:createHash('sha256').update(result).digest('hex')}));
