import * as renderer from 'lume-ssr';
export default { fetch(request) {
    const name = new URL(request.url).searchParams.get('q') || 'renderToString';
    return new Response(typeof renderer[name]);
}};
