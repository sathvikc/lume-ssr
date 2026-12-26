import { h, renderToString, htmlResponse, sequenceResponse } from 'lume-ssr';

export type Kind = 'native' | 'html' | 'ordered';
type Props = { theme: string };

function Page({ theme }: Props) {
    return <main><h1>Preference preview</h1><p>{theme}</p></main>;
}
export async function response(kind: Kind, headers: HeadersInit, head: boolean, signal: AbortSignal, start: () => void) {
    const props = { theme: 'Blue & <preview>' };
    if (head) return new Response(null, { headers });
    if (kind === 'native') {
        start();
        return new Response(await renderToString(Page, props), { headers });
    }
    if (kind === 'html') return htmlResponse(() => { start(); return <Page {...props} />; }, { headers, signal, progressive: false });
    return sequenceResponse(async function* () {
        start();
        yield <Page {...props} />;
    }, { headers, signal });
}
