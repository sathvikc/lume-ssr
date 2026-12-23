import {
    h, htmlResponse, renderToStream, Suspense, renderArray, renderDocument, renderToString, serializeState,
    type SafeString, type Child, type Component, type Element
} from 'lume-ssr';

const Item = async ({ label }: { label: string }) => <li>{label}</li>;
const items = ['A&B', '<two>'];
const list = <ul>{items.map(label => <Item label={label} />)}</ul>;
const expected = '<li>A&amp;B</li><li>&lt;two&gt;</li>';

const sync: string = renderArray([1, 2], n => String(n));
const shell: string = renderDocument({ body: sync });
const rows: string | Promise<string> = renderArray(items, async label => <Item label={label} />);
const page: Promise<string> = renderDocument({ body: Promise.resolve(list) });
const mixed: string | Promise<string> = renderDocument({ body: list, scripts: serializeState(items) });
// @ts-expect-error Promises must never match the synchronous SafeString overload.
const wrong: string = renderToString(Promise.resolve('text'));
// @ts-expect-error A list callback returning a Promise may render asynchronously.
const wrongList: string = renderArray(items, async label => <Item label={label} />);
// @ts-expect-error A thenable is not a SafeString.
const fake: SafeString = Promise.resolve('text');
// @ts-expect-error Component props are checked.
const invalid = <Item label={42} />;

if (await rows !== expected || !shell.includes(sync) || !(await mixed).includes('application/json')) {
    throw new Error('Invalid helper output');
}
const fragment = await htmlResponse(() => list).text();
if (fragment !== '<ul>' + expected + '</ul>' || !(await page).includes(fragment)) {
    throw new Error('Invalid TSX output');
}
if (await renderToString(h('i', null, Promise.resolve([Promise.resolve('<')]))) !== '<i>&lt;</i>') {
    throw new Error('Invalid nested output');
}

const Label: Component<{ label: string }> = ({ label }) => <p>{label}</p>;
const annotated: Element = <Label label="OK" />;
const like: PromiseLike<string> = Promise.resolve('<ok>');
const promised = <p>{like}</p>;
async function childText(value: Child) {
    return String(await value);
}
const plain: string = h(() => 'plain', null);
if (await renderToString(annotated) !== '<p>OK</p>' ||
    await renderToString(promised) !== '<p>&lt;ok&gt;</p>' ||
    await childText(like) !== '<ok>' || plain !== 'plain') {
    throw new Error('Invalid annotated component or promise-like child');
}

const request = new AbortController();
const stream = renderToStream(Label, { label: 'reading' }, { signal: request.signal });
if (await new Response(stream).text() !== '<p>reading</p>') throw new Error('Stream options');
const response = htmlResponse(Label, { props: { label: 'unread' }, signal: request.signal });
request.abort('gone');
if (await response.text().then(() => false, reason => reason === 'gone') !== true) {
    throw new Error('Response signal');
}
// @ts-expect-error Signals must implement AbortSignal.
if (false) renderToStream(Label, { label: 'invalid' }, { signal: 'invalid' });

const bufferedResponse = htmlResponse(
    () => <Suspense fallback="loading"><Item label="A&B" /></Suspense>,
    { progressive: false, nonce: 'unused' }
);
if (await bufferedResponse.text() !== '<li>A&amp;B</li>') throw new Error('Buffered response');
const nonceResponse = htmlResponse(
    () => <Suspense fallback="loading"><Item label="A&B" /></Suspense>,
    { nonce: 'test' }
);
if (!(await nonceResponse.text()).includes('<script nonce="test">')) throw new Error('Nonce option');
// @ts-expect-error The progressive policy must be a boolean.
if (false) htmlResponse(Label, { progressive: 'false' });
// @ts-expect-error A nonce is a string.
if (false) renderToStream(Label, {}, { nonce: 123 });
