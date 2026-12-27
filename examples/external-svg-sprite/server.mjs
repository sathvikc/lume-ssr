import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {pathToFileURL} from 'node:url';
import {h,raw,renderToString,htmlResponse,sequenceResponse} from 'lume-ssr';
import {Page,Migration,symbols,sprite,asset,open,close,label} from './view.js';

const esc=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const svg='width="24" height="24" viewBox="0 0 16 16" preserveAspectRatio="xMidYMid meet"';
const use=(attrs)=>'<use '+attrs+' width="16" height="16"></use>';
const nativeIcon=(href)=>'<svg '+svg+' aria-hidden="true">'+use('href="'+esc(href)+'"')+'</svg>';
function nativePage(strategy,next){
    const href=name=>(strategy==='external'?asset:'')+'#'+name;
    return open+'<main><h1>Stock status</h1>'+
        (strategy==='inline'?'<svg width="0" height="0" aria-hidden="true"><defs>'+symbols+'</defs></svg>':'')+
        '<ul>'+Array.from({length:6},(_,i)=>'<li>'+nativeIcon(href(i%2?'waiting':'ready'))+' '+esc(i%2?'Waiting':label)+'</li>').join('')+
        '</ul><a id="next-report" href="'+esc(next)+'">'+nativeIcon(href('next'))+' Next report</a></main>'+close;
}
function nativeMigration(){
    const ready=asset+'#ready',waiting=asset+'#waiting',ns=' xmlns:xlink="http://www.w3.org/1999/xlink"';
    return open+'<main><h1>Native SVG references</h1>'+
        '<svg '+svg+' role="img" aria-labelledby="title"'+ns+'><title id="title">'+esc(label)+'</title>'+use('id="modern" href="'+ready+'"')+'</svg>'+
        '<svg '+svg+' aria-hidden="true"'+ns+'>'+use('id="legacy" xlink:href="'+waiting+'"')+'</svg>'+
        '<svg '+svg+' aria-hidden="true"'+ns+'>'+use('id="both" href="'+ready+'" xlink:href="'+waiting+'"')+'</svg>'+
        '<svg '+svg+' aria-hidden="true">'+use('id="wrong" xlinkHref="'+ready+'"')+'</svg><p>Text remains readable without the artwork.</p></main>'+close;
}
export async function startServer(){
    let hits=0;
    const server=createServer(async(req,res)=>{
        if(req.url===asset){
            const headers={'content-type':'image/svg+xml; charset=utf-8','cache-control':'public, max-age=3600, immutable'};
            if(req.method==='HEAD')return res.writeHead(200,headers).end();
            if(req.method!=='GET')return res.writeHead(405,{...headers,allow:'GET, HEAD'}).end();
            hits++;return res.writeHead(200,headers).end(sprite);
        }
        const match=/^\/(native|sync|resolved|ordered)\/(migration|inline|external|blocked)(?:\/(one|two))?$/.exec(req.url??'');
        if(!match)return res.writeHead(404).end();
        const [,kind,mode,page]=match;
        if((mode==='migration')===!!page)return res.writeHead(404).end();
        const headers={'content-type':'text/html; charset=utf-8','cache-control':'no-store',
            'content-security-policy':"default-src 'none'; script-src 'none'; base-uri 'none'; img-src "+(mode==='blocked'?"'none'":"'self'")};
        if(req.method==='HEAD')return res.writeHead(200,headers).end();
        if(req.method!=='GET')return res.writeHead(405,{...headers,allow:'GET, HEAD'}).end();
        const strategy=mode==='inline'?'inline':'external';
        const next='/'+kind+'/'+mode+'/'+(page==='one'?'two':'one');
        try{
            if(kind==='native')return res.writeHead(200,headers).end(mode==='migration'?nativeMigration():nativePage(strategy,next));
            const view=()=>mode==='migration'?h(Migration,null):h(Page,{strategy,next});
            if(kind==='sync')return res.writeHead(200,headers).end(open+await renderToString(view())+close);
            const controller=new AbortController();res.on('close',()=>{if(!res.writableFinished)controller.abort();});
            const response=kind==='resolved'?htmlResponse(async()=>raw(open+await renderToString(view())+close),
                {progressive:false,headers,signal:controller.signal}):
                sequenceResponse(async function*(){yield view();},{before:()=>raw(open),after:()=>raw(close),headers,signal:controller.signal});
            res.writeHead(200,headers);await pipeline(Readable.fromWeb(response.body),res);
        }catch(error){if(res.headersSent)res.destroy(error);else res.writeHead(500,headers).end('Unable to render');}
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    return {origin:'http://127.0.0.1:'+server.address().port,hits:()=>hits,
        close:()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);})};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const app=await startServer();console.log(app.origin+'/sync/external/one');
}
