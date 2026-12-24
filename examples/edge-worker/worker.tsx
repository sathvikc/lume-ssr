import { htmlResponse, renderDocument, Suspense } from 'lume-ssr';

const CSP = "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
const headers = (nonce?: string) => ({
    'content-security-policy': CSP + (nonce ? `; script-src 'nonce-${nonce}'` : "; script-src 'none'"),
    'cache-control': 'no-store'
});

// Cancellation belongs to the application, not to an arbitrary promise.
function wait(ms: number, signal: AbortSignal): Promise<string> {
    return new Promise((resolve, reject) => {
        if (signal.aborted) { reject(signal.reason); return; }
        const abort = () => {
            clearTimeout(timer);
            signal.removeEventListener('abort', abort);
            reject(signal.reason);
        };
        const timer = setTimeout(() => {
            signal.removeEventListener('abort', abort);
            resolve('Ready & checked');
        }, ms);
        signal.addEventListener('abort', abort, { once: true });
    });
}

function Page({ query, work }: { query: string; work: Promise<string> }) {
    return renderDocument({
        head: <title>Edge report</title>,
        body: <main>
            <h1>Edge report</h1>
            <form method="get" action="/">
                <label htmlFor="query">Filter</label>
                <input id="query" name="q" type="search" value={query} />
                <button type="submit">Apply</button>
            </form>
            <p>Filter: {query}</p>
            <Suspense fallback={<p>Loading report</p>}>
                {work.then(text => <p>{text}</p>)}
            </Suspense>
        </main>
    });
}

export default {
    async fetch(request: Request): Promise<Response> {
        const url = new URL(request.url);
        const progressive = url.pathname === '/progressive';
        if (url.pathname !== '/' && !progressive) {
            return htmlResponse(() => renderDocument({ body: <main><h1>Not found</h1></main> }),
                { progressive: false, status: 404, headers: headers(), signal: request.signal });
        }

        // The nonce is fresh per response. The progressive route is optional;
        // normal navigation returns resolved HTML without scripts.
        const nonce = progressive ? crypto.randomUUID() : undefined;
        const query = url.searchParams.get('q') ?? '';
        const work = wait(progressive ? 1000 : 0, request.signal);
        return htmlResponse(Page, {
            props: { query, work },
            progressive, nonce, headers: headers(nonce), signal: request.signal
        });
    }
};
