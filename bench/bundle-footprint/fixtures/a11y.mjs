import { h, renderToString, enableA11yWarnings } from 'lume-ssr';
let count = 0;
enableA11yWarnings(()=>count++);
export default { fetch(request) {
    count=0;
    const q = new URL(request.url).searchParams.get('q') || '';
    const body=renderToString(h('main',null,h('img',{src:'/logo.png'}),h('p',null,q)));
    return new Response(body,{headers:{'content-type':'text/html; charset=utf-8','x-warning-count':String(count)}});
}};
