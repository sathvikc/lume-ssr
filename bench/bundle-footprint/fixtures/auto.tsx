import { renderToString } from 'lume-ssr';
export default { async fetch(request: Request) {
    const q = new URL(request.url).searchParams.get('q') || '';
    return new Response(await renderToString(<main><h1>Report</h1><p title={q}>{q}</p></main>),
        { headers: {'content-type':'text/html; charset=utf-8'} });
}};
