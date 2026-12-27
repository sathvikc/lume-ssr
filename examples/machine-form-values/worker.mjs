import {startServer} from './server.mjs';
const app=await startServer();
process.send({origin:app.origin,node:process.version});
process.on('message',async m=>{if(m==='close'){await app.close();process.disconnect();}});
