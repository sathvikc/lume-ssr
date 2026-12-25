import { Suspense, renderDocument } from 'lume-ssr';

export function RequestCard({ id, title, note, mode = 'open' }: {
    id: string; title: string; note: string | Promise<string>; mode?: 'open' | 'closed';
}) {
    return <request-card id={id}>
        <template shadowrootmode={mode}>
            <link rel="stylesheet" href="/card.css" />
            <section aria-labelledby="heading">
                <h2 id="heading"><slot name="title">Request</slot></h2>
                <p id="note">{note}</p>
                <form action="/receipt" method="get">
                    <input type="hidden" name="card" value={id} />
                    <label for="units">Units</label>
                    <input id="units" type="number" name="units" min="1" required value="1" />
                    <button type="submit">Request</button>
                </form>
                <details><summary>More information</summary><slot /></details>
                <output hidden>Not enhanced</output>
            </section>
        </template>
        <span slot="title">{title}</span>
        <p>Ships after review.</p>
    </request-card>;
}

export function Cards({ deferred, closed = false, enhance = false }: {
    deferred?: Promise<string>; closed?: boolean; enhance?: boolean;
}) {
    return renderDocument({
        head: <><title>Supply requests</title><link rel="stylesheet" href="/page.css" /></>,
        body: <main>
            <h1>Supply requests</h1>
            <RequestCard id="east" title="East workshop" note={'<img src=x onerror=alert(1)> &copy;'} />
            {closed && <RequestCard id="closed" title="Closed example" note="Native controls still work" mode="closed" />}
            <div id="west-region"><Suspense fallback={<p>Waiting for west</p>}>
                <RequestCard id="west" title="West workshop" note={deferred ?? 'West stock ready'} />
            </Suspense></div>
            {enhance && <script type="module" src="/upgrade.js" />}
        </main>
    });
}

export function InnerBoundary({ pending }: { pending: Promise<string> }) {
    return <request-card><template shadowrootmode="open">
        <Suspense fallback={<span>Waiting</span>}>{pending}</Suspense>
    </template></request-card>;
}
