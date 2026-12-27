import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {pathToFileURL} from 'node:url';
import {h,raw,renderToString,htmlResponse,sequenceResponse} from 'lume-ssr';
import {Page,initial,malformed,hostile,open,close,display} from './view.js';
const headers={'content-type':'text/html; charset=utf-8','cache-control':'no-store',
    'content-security-policy':"default-src 'none'; script-src 'none'; form-action 'self'; base-uri 'none'"};
const esc=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
// Independent static HTML oracle. The leading LF here compensates for
// the native parser's textarea initial-newline rule, not a renderer hook.
function native({action,values,error='',success=false}){
    const v=values, text=esc(v.note), note=/^[\r\n]/.test(v.note)?'\n'+text:text;
    return open+'<main><h1>Workshop booking</h1><p>Choose local facility time (America/Chicago), not your browser time zone.</p><p>Example German display: <span id="display">'+esc(display(1.5))+'</span></p>'+
        (success?'<p id="receipt">Requested '+esc(v.slot)+' — '+esc(v.quantity)+' — '+text+'</p>':
            (error?'<p id="error">'+esc(error)+'</p><p id="attempt">Submitted: '+esc(v.slot)+' / '+esc(v.quantity)+'</p>':'')+
            '<form method="post" action="'+esc(action)+'"><p><label for="slot">Local slot</label> <input id="slot" name="slot" type="datetime-local" min="2027-01-11T09:00" max="2027-01-11T11:00" step="1800" value="'+esc(v.slot)+'" required></p>'+
            '<p><label for="quantity">Quantity</label> <input id="quantity" name="quantity" type="number" min="0.25" max="5" step="0.25" value="'+esc(v.quantity)+'" required></p>'+
            '<p><label for="note">Note</label> <textarea id="note" name="note">'+note+'</textarea></p><button type="submit" name="intent" value="request">Request slot</button></form>')+
        '</main>'+close;
}
const slots=new Set(['2027-01-11T09:00','2027-01-11T09:30','2027-01-11T10:00','2027-01-11T10:30','2027-01-11T11:00']);
// Compare decimal digits, not binary floating-point approximations.
// The raw body limit bounds the string length; leading/trailing zeros are fine.
function validQuantity(value){
    const match=/^0*([0-5])(?:\.(\d+))?$/.exec(value);
    if(!match||match[0]!==value)return false;
    const [,integer,fraction='']=match;
    const whole=fraction===''||/^0+$/.test(fraction);
    const quarter=/^(?:25|5|75)0*$/.test(fraction);
    return (whole&&integer!=='0')||(quarter&&integer!=='5');
}
function validate(values){
    // This finite fixture accepts only advertised local slots and decimal
    // quarters. The actual timezone/availability policy belongs to the app.
    if(!slots.has(values.slot))return 'Choose an advertised local slot.';
    if(!validQuantity(values.quantity))
        return 'Choose a quantity in quarter units, between 0.25 and 5.';
    if(values.slot==='2027-01-11T09:30')return 'This slot is no longer available. Choose another.';
    return '';
}
export async function startServer(){
    const server=createServer(async(req,res)=>{
        const match=/^\/(native|sync|resolved|ordered)(\/invalid|\/hostile)?$/.exec(req.url??'');
        if(!match)return res.writeHead(404).end();
        const [,kind,invalid]=match;
        const send=(status,body='')=>res.writeHead(status,headers).end(body);
        if(req.method==='HEAD')return send(200);
        if(req.method!=='GET'&&(req.method!=='POST'||invalid))
            return res.writeHead(405,{...headers,allow:invalid?'GET, HEAD':'GET, HEAD, POST'}).end();
        let values=invalid==='/hostile'?hostile:invalid?malformed:initial,error='',status=200,success=false;
        try{
            if(req.method==='POST'){
                if(!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type']??''))return send(415,'Expected form data');
                if(Number(req.headers['content-length'])>4096)return send(413,'Form too large');
                const chunks=[];let count=0;
                for await(const chunk of req){count+=chunk.length;if(count>4096)return send(413,'Form too large');chunks.push(chunk);}
                const data=new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
                const names=['slot','quantity','note','intent'];
                if(names.some(name=>data.getAll(name).length!==1)||[...data.keys()].some(name=>!names.includes(name))||data.get('intent')!=='request')return send(400,'Invalid fields');
                values={slot:data.get('slot'),quantity:data.get('quantity'),note:data.get('note').replace(/\r\n?/g,'\n')};
                error=validate(values);status=error?422:200;success=!error;
            }
            const props={action:'/'+kind,values,error,success};
            if(kind==='native')return send(status,native(props));
            if(kind==='sync')return send(status,open+await renderToString(h(Page,props))+close);
            const controller=new AbortController();
            res.on('close',()=>{if(!res.writableFinished)controller.abort();});
            const response=kind==='resolved'?htmlResponse(async()=>raw(open+await renderToString(h(Page,props))+close),
                {progressive:false,status,headers,signal:controller.signal}):
                sequenceResponse(async function*(){yield h(Page,props);},
                    {before:()=>raw(open),after:()=>raw(close),status,headers,signal:controller.signal});
            res.writeHead(response.status,headers);await pipeline(Readable.fromWeb(response.body),res);
        }catch(error){if(res.headersSent)res.destroy(error);else send(500,'Unable to render');}
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    return {origin:'http://127.0.0.1:'+server.address().port,close:()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);})};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const app=await startServer();console.log(app.origin+'/sync');
}
