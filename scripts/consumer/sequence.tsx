import { h, renderSequence, sequenceResponse, raw, type Child, type SequenceResponseOptions } from 'lume-ssr';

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

type Row = { name: string };
async function* openRows(signal: AbortSignal): AsyncGenerator<Row> {
    signal.throwIfAborted();
    yield { name: '<unsafe>' };
}
const options: SequenceResponseOptions<Row> = {
    before: () => raw('<ul>'),
    render: (row, signal) => {
        signal.throwIfAborted();
        return <li>{row.name}</li>;
    },
    after: () => raw('</ul>'),
    status: 202
};
const response: Response = sequenceResponse(openRows, options);
if (response.status !== 202 || await response.text() !== '<ul><li>&lt;unsafe&gt;</li></ul>') {
    throw new Error('Invalid composed response');
}
if (await sequenceResponse(openRows, { render: row => <p>{row.name}</p> }).text() !== '<p>&lt;unsafe&gt;</p>') {
    throw new Error('Invalid inferred row type');
}
const textOptions: SequenceResponseOptions<string> = {
    render: (value) => <p>{value}</p>
};
if (await sequenceResponse(async function* () { yield 'test'; }, textOptions).text() !== '<p>test</p>') {
    throw new Error('Invalid reusable child options');
}
function compositionTypes() {
    // @ts-expect-error A mapper is required for object rows.
    sequenceResponse(openRows);
    // @ts-expect-error Required mapper must be included in named options.
    const missing: SequenceResponseOptions<Row> = { status: 200 };
    // @ts-expect-error Wrong row type.
    sequenceResponse(openRows, { render: (row: { id: number }) => row.id });
    // @ts-expect-error Mapper result must be a child.
    renderSequence(openRows, { render: row => ({ name: row.name }) });
    // @ts-expect-error Shell callback cannot be eager.
    sequenceResponse(report, { before: '<p>bad</p>' });
    // @ts-expect-error Completion callback must return a child.
    sequenceResponse(report, { after: () => ({ bad: true }) });
    // @ts-expect-error Native response wrapper has no progressive swaps.
    sequenceResponse(report, { progressive: true });
    // @ts-expect-error Explicit factory required.
    sequenceResponse(report(new AbortController().signal));
    void missing;
}
void compositionTypes;

function* syncRows(signal: AbortSignal): Generator<Row> {
    signal.throwIfAborted();
    yield { name: '<sync row>' };
}
const syncResponse = sequenceResponse(syncRows, { render: row => <li>{row.name}</li> });
if (await syncResponse.text() !== '<li>&lt;sync row&gt;</li>') throw new Error('Invalid sync row inference');
const plain = renderSequence(() => ['<one>', 'two'].values());
if (await new Response(plain).text() !== '&lt;one&gt;two') throw new Error('Invalid sync child iterator');
const syncMapped = renderSequence(syncRows, { render: row => <p>{row.name}</p> });
if (await new Response(syncMapped).text() !== '<p>&lt;sync row&gt;</p>') throw new Error('Invalid sync mapper');
const syncOptions: SequenceResponseOptions<Row> = { render: row => <p>{row.name}</p> };
if (await sequenceResponse(syncRows, syncOptions).text() !== '<p>&lt;sync row&gt;</p>') throw new Error('Invalid named sync options');
const source: (signal: AbortSignal) => Iterator<Row> | AsyncIterator<Row> = signal =>
    signal.aborted ? syncRows(signal) : openRows(signal);
if (await sequenceResponse(source, { render: row => <p>{row.name}</p> }).text() !== '<p>&lt;unsafe&gt;</p>') throw new Error('Invalid mixed iterator source');
if (await sequenceResponse(function* () { yield Promise.resolve('<promise>'); }).text() !== '&lt;promise&gt;') throw new Error('Invalid async child from sync iterator');
function syncTypes() {
    // @ts-expect-error A mapper remains required for synchronous object rows.
    renderSequence(syncRows);
    // @ts-expect-error A mapper remains required in the response form.
    sequenceResponse(syncRows);
    // @ts-expect-error A wrong row type is not accepted.
    sequenceResponse(syncRows, { render: (row: { id: number }) => row.id });
    // @ts-expect-error The mapper must still return a renderable child.
    renderSequence(syncRows, { render: row => ({ name: row.name }) });
    // @ts-expect-error A bare array is not an iterator.
    sequenceResponse(() => ['one', 'two']);
    // @ts-expect-error The source must be a factory, not an opened iterator.
    sequenceResponse(['one', 'two'].values());
    // @ts-expect-error A promised iterator does not satisfy the synchronous factory contract.
    renderSequence(async () => ['one', 'two'].values());
}
void syncTypes;
