import { h, renderToString } from 'lume-ssr';
export default { async fetch(request) {
    const q = new URL(request.url).searchParams.get('q') || '';
    return new Response(await renderToString(h('main',null,h('h1',null,'Report'),h('p',{title:q},Promise.resolve(q)))),
        {headers:{'content-type':'text/html; charset=utf-8'}});
}};
