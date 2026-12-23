import {
    h, htmlResponse, renderArray, renderDocument, renderToString, serializeState,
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
