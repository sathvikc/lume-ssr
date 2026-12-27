import { escapeHtml } from 'lume-ssr/utils';
export default { fetch(request) {
    return new Response(escapeHtml(new URL(request.url).searchParams.get('q') || ''),
        {headers:{'content-type':'text/html; charset=utf-8'}});
}};
