import { h, raw, htmlResponse, sequenceResponse, Suspense } from 'lume-ssr';

export const literal = 'Literal <img src=x onerror=alert(1)> &copy; </template><script>not a script</script>';
type Gates = { parent: Promise<string>; child: Promise<string>; sibling: Promise<string> };
const opening = raw('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Report</title></head><body>');
const closing = raw('</body></html>');

function Page({ gates }: { gates: Gates }) {
    return <main>
        <h1>Report</h1><label htmlFor="outside">Note</label><input id="outside" value="initial" />
        <section id="outer">
            <Suspense fallback={<p id="parent-wait">Parent waiting</p>}
                onError={() => <p id="recovered">{literal}</p>}>
                <article id="parent-final">
                    <Suspense fallback={<p id="child-wait">Child waiting</p>}>
                        <p id="child-final">{gates.child}</p>
                    </Suspense>
                    <p id="parent-value">{gates.parent}</p>
                </article>
            </Suspense>
        </section>
        <section id="sibling">
            <Suspense fallback={<p id="sibling-wait">Sibling waiting</p>}>
                <p id="sibling-final">{gates.sibling}</p>
            </Suspense>
        </section>
    </main>;
}

export function response(gates: Gates, mode: 'progressive' | 'resolved' | 'ordered', nonce: string, headers: HeadersInit) {
    if (mode === 'ordered') return sequenceResponse(async function* () {
        yield await gates.parent;
        yield await gates.child;
        yield await gates.sibling;
    }, {
        headers,
        before: () => [opening, raw('<main><h1>Report</h1>')],
        render: value => <p class="row">{value}</p>,
        after: () => [<p id="complete">Complete</p>, raw('</main>'), closing]
    });
    return htmlResponse(() => [opening, <Page gates={gates} />, closing], {
        headers, nonce, progressive: mode === 'progressive'
    });
}
