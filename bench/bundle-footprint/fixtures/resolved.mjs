import { h, htmlResponse } from 'lume-ssr';
export default { fetch(request) {
    const q = new URL(request.url).searchParams.get('q') || '';
    return htmlResponse(() => h('main',null,h('h1',null,'Report'),h('p',{title:q},Promise.resolve(q))),
        {progressive:false,signal:request.signal});
}};
