import { h } from 'lume-ssr/jsx';
import { renderToString } from 'lume-ssr/render';
export default { fetch(request) {
    const q = new URL(request.url).searchParams.get('q') || '';
    return new Response(renderToString(h('main', null, h('h1', null, 'Report'), h('p', {title:q}, q))),
        { headers: {'content-type':'text/html; charset=utf-8'} });
}};
