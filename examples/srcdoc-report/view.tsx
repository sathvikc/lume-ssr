import { h, Fragment } from 'lume-ssr';

export const label = 'Tea & "café" 🍵 <mark id="unexpected">draft</mark> &lt;literal&gt; </template> </iframe>';
export function Report({ name }: { name: string }) {
    return <main id="report">
        <h1 id="label" title={name}>{name}</h1>
        <svg role="img" aria-labelledby="chart-title" viewBox="0 0 150 48" width="150" height="48">
            <title id="chart-title">{name}: 8 items</title>
            <rect id="bar" x="0" y="0" width="80" height="20" fill="teal" />
            <text id="chart-label" x="0" y="40">{name}</text>
        </svg>
        <table><caption>Stock</caption><tbody><tr><th scope="row">{name}</th><td>8</td></tr></tbody></table>
    </main>;
}
export function Preview({ document, name }: { document: string; name: string }) {
    return <iframe id="preview" title={name} sandbox="" srcdoc={document} width="600" height="250"></iframe>;
}
