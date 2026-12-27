import './register.mjs';
import { h } from 'lume-ssr/jsx';
import { renderToString } from 'lume-ssr/render';
import { raw, SafeString } from 'lume-ssr/utils';
import { SafeString as RootSafeString } from 'lume-ssr';
export default { fetch(request) {
    const value=raw('<b>Reviewed fixed markup</b>');
    if (!(value instanceof SafeString) || !(value instanceof RootSafeString) || SafeString !== RootSafeString)
        throw new Error('Different SafeString class');
    return new Response(renderToString(h('p',null,value,new URL(request.url).searchParams.get('q') || '')),
      {headers:{'content-type':'text/html; charset=utf-8'}});
}};
