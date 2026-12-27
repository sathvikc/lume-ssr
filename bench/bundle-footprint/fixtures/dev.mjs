import { jsxDEV } from 'lume-ssr/jsx-dev-runtime';
import { renderToString } from 'lume-ssr/render';
export default { async fetch(request) {
    const q = new URL(request.url).searchParams.get('q') || '';
    return new Response(await renderToString(jsxDEV('main',{children:[
        jsxDEV('h1',{children:'Report'},undefined,false,undefined,undefined),
        jsxDEV('p',{title:q,children:q},undefined,false,undefined,undefined)
    ]},undefined,true,undefined,undefined)),{headers:{'content-type':'text/html; charset=utf-8'}});
}};
