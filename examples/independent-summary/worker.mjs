import { startServer, demandFixture } from './server.mjs';
import assert from 'node:assert/strict';
let app;
process.on('message',async({id,command,value})=>{
    try{
        let result;
        if(command==='start'){app=await startServer({hold:true});result={origin:app.origin,node:process.version};}
        else if(command==='prepare')app.prepare(value.id,value.options);
        else if(command==='stats')result=app.stats(value);
        else if(command==='release')app.release(value.id,value.key);
        else if(command==='demand'){
            const f=demandFixture(),r=f.response.body.getReader();
            assert.equal(f.stats.opened,0);
            const shell=await r.read();assert.match(new TextDecoder().decode(shell.value),/<iframe /);
            assert.equal(f.stats.opened,0);
            const pending=r.read();for(let i=0;i<100&&f.stats.requested===0;i++)await new Promise(r=>setImmediate(r));
            assert.equal(f.stats.requested,1);f.release('first');assert.match(new TextDecoder().decode((await pending).value),/<tr data-row="1"/);
            await new Promise(r=>setImmediate(r));assert.equal(f.stats.requested,1);
            const next=r.read();for(let i=0;i<100&&f.stats.requested===1;i++)await new Promise(r=>setImmediate(r));
            assert.equal(f.stats.requested,2);await r.cancel();assert.equal((await next).done,true);
            assert.equal(f.stats.returned,1);assert.equal(f.stats.released,1);result={...f.stats};
        }else if(command==='close')await app.close();
        else throw Error('Unknown command');
        process.send({id,result},()=>{if(command==='close')process.disconnect();});
    }catch(error){process.send({id,error:error.stack});}
});
