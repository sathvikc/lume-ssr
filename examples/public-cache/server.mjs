import { createServer } from 'node:http';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { createCatalog } from './app.mjs';

export async function startServer() {
    const app=createCatalog();
    await app.publish(1);
    const server=createServer({rejectNonStandardBodyWrites:true},async(req,res)=>{
        try {
            const response=await app.fetch(new Request('http://127.0.0.1'+req.url,{method:req.method,headers:req.headers}));
            res.writeHead(response.status,Object.fromEntries(response.headers));
            if(response.body)res.end(Buffer.from(await response.arrayBuffer()));
            else res.end();
        } catch(error) {
            if(!res.headersSent)res.writeHead(500,{'cache-control':'no-store'});
            res.end();
        }
    });
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    return {app,origin:'http://127.0.0.1:'+server.address().port,
        close:async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
    const {origin}=await startServer();
    console.log(origin+'/catalog');
}
