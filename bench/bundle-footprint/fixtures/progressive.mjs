import { h, htmlResponse, Suspense } from 'lume-ssr';
export default { fetch(request) {
    const q = new URL(request.url).searchParams.get('q') || '';
    return htmlResponse(() => h('main',null,h('h1',null,'Report'),
        Suspense({fallback:h('p',null,'Loading'),children:new Promise(resolve=>setTimeout(()=>resolve(h('p',null,q)),2))})),
        {nonce:'local-probe',signal:request.signal,
         headers:{'content-security-policy':"default-src 'none'; script-src 'nonce-local-probe'"}});
}};
