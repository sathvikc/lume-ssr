import { htmlResponse, renderToStream, Suspense } from 'lume-ssr';
import worker from './worker.js';

// A deterministic stream probe executed inside the Worker, not by Node.
async function probe() {
    function check(condition: unknown, label: string): asserts condition {
        if (!condition) throw new Error(label);
    }
    const read = async (reader: ReadableStreamDefaultReader<Uint8Array>) => {
        const result = await reader.read();
        check(!result.done, 'unexpected end of stream');
        return new TextDecoder().decode(result.value);
    };
    let release!: (value: string) => void;
    const hold = new Promise<string>(resolve => { release = resolve; });
    const reader = renderToStream(() => <main><Suspense fallback="Waiting">{hold}</Suspense></main>,
        {}, { nonce: 'probe' }).getReader();
    const shell = await read(reader);
    check(shell.includes('Waiting') && !shell.includes('data-lume-chunk="0"'), 'shell first');
    release('<done>');
    const swap = await read(reader);
    check(swap.includes('&lt;done&gt;') && swap.includes('nonce="probe"'), 'escaped swap + nonce');
    check((await reader.read()).done, 'normal completion');

    let fail!: (reason: unknown) => void;
    const pending = new Promise<string>((_, reject) => { fail = reject; });
    const cancelled = renderToStream(() => <main><Suspense fallback="Waiting">{pending}</Suspense></main>).getReader();
    await read(cancelled);
    const pendingRead = cancelled.read();
    await cancelled.cancel();
    fail(new Error('late cancelled work'));
    check((await pendingRead).done, 'cancel closes reader');

    const controller = new AbortController();
    const aborted = renderToStream(() => new Promise<never>(() => {}), {}, { signal: controller.signal }).getReader();
    const reason = new Error('stopped');
    const reading = aborted.read();
    controller.abort(reason);
    let observed: unknown;
    try { await reading; } catch (error) { observed = error; }
    check(observed === reason, 'abort reason identity');

    const recovered = htmlResponse(() => <main><Suspense
        fallback="Waiting" onError={() => <p>Unable to load report</p>}>
        {Promise.reject(new Error('internal error'))}
    </Suspense></main>, { progressive: false });
    check(await recovered.text() === '<main><p>Unable to load report</p></main>', 'buffered error recovery');
    return Response.json({ shell: true, cancellation: true, abort: true, recovery: true });
}

// This wrapper is for local verification only. The adopter uses worker.tsx.
export default {
    fetch(request: Request) {
        const url = new URL(request.url);
        if (url.pathname === '/runtime') {
            const host = globalThis as unknown as Record<string, unknown>;
            return Response.json({
                process: typeof host.process, Buffer: typeof host.Buffer,
                signal: request.signal instanceof AbortSignal
            });
        }
        if (url.pathname === '/probe') { console.log('local-ssr-probe-observed'); return probe(); }
        if (url.searchParams.get('q') === 'disconnect') {
            request.signal.addEventListener('abort', () => console.log('local-ssr-abort-observed'), { once: true });
        }
        return worker.fetch(request);
    }
};
