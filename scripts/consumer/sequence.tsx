import { h, renderSequence, raw, type Child } from 'lume-ssr';

async function* report(signal: AbortSignal): AsyncGenerator<Child> {
    if (signal.aborted) throw signal.reason;
    yield raw('<main>');
    yield <p>{'<unsafe>'}</p>;
    yield [' &copy;', Promise.resolve(<b>Done</b>)];
    yield raw('</main>');
}
const body: ReadableStream<Uint8Array> = renderSequence(report);
if (await new Response(body).text() !== '<main><p>&lt;unsafe&gt;</p> &amp;copy;<b>Done</b></main>') {
    throw new Error('Invalid ordered fragment output');
}
function typeOnly() {
    // @ts-expect-error Explicit factory required, not an already opened generator.
    renderSequence(report(new AbortController().signal));
    // @ts-expect-error A promise of an iterator is not an iterator factory result.
    renderSequence(async () => report(new AbortController().signal));
    // @ts-expect-error An arbitrary object is not a renderable child.
    renderSequence(async function* () { yield { arbitrary: true }; });
    // @ts-expect-error The source must return an iterator, not a plain array.
    renderSequence(() => ['a', 'b']);
    // @ts-expect-error Ordered streams do not have progressive swap options.
    renderSequence(report, { progressive: true });
}
void typeOnly;
