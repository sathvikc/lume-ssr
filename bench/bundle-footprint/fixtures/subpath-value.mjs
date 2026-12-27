import { renderToString } from 'lume-ssr/render';
export default { async fetch() {
    return new Response(await renderToString(['<h1>Trusted fixed title</h1>', Promise.resolve('<p>Fixed markup</p>')]),
        {headers:{'content-type':'text/html; charset=utf-8'}});
}};
