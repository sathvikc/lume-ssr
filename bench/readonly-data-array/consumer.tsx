import { h, renderArray, escapeHtml } from 'lume-ssr';
import { renderArray as renderList } from 'lume-ssr/render';

type Row = { readonly id: number; readonly label: string };
const rows: readonly Row[] = Object.freeze([
    Object.freeze({ id: 1, label: 'Tea & coffee' }),
    Object.freeze({ id: 2, label: '<data>' }),
    Object.freeze({ id: 3, label: 'Rice' })
]);
const labels = ['Guide', 'FAQ & help'] as const;
const frozen = Object.freeze([4, 5]);
const before = JSON.stringify(rows);
const expected = '<li>Tea &amp; coffee</li><li>&lt;data&gt;</li><li>Rice</li>';

const synchronous: string = renderArray(rows, row => {
    const id: number = row.id;
    if (id < 1) throw Error('unexpected row');
    return '<li>' + escapeHtml(row.label) + '</li>';
});
const navigation: string = renderList(labels, label => {
    const exact: 'Guide' | 'FAQ & help' = label;
    return '<a>' + escapeHtml(exact) + '</a>';
});
const frozenResult: string = renderArray(frozen, value => String(value));
const explicit: string = renderList<Row>(rows, row => String(row.id));
const mutable: string = renderArray([1, 2, 3], value => String(value));

let resolve!: () => void;
const gate = new Promise<void>(finish => { resolve = finish; });
const calls: number[] = [];
const pending: string | Promise<string> = renderList(rows, row => {
    calls.push(row.id);
    if (row.id === 1) return gate.then(() => <li>{row.label}</li>);
    return <li>{row.label}</li>;
});
const asynchronous: string | Promise<string> = renderArray(rows, async row => <li>{row.label}</li>);
const empty: readonly Row[] = Object.freeze([]);
const emptyResult: string | Promise<string> = renderList(empty, async row => <li>{row.label}</li>);

if (typeof synchronous !== 'string' || synchronous !== expected ||
    navigation !== '<a>Guide</a><a>FAQ &amp; help</a>' ||
    frozenResult !== '45' || explicit !== '123' || mutable !== '123' ||
    !(pending instanceof Promise) || JSON.stringify(calls) !== '[1,2,3]' ||
    !(asynchronous instanceof Promise) || emptyResult !== '' ||
    renderArray !== renderList) throw Error('unexpected sync output, identity or pending order');
resolve();
const mixedOutput = await pending;
const asyncOutput = await asynchronous;
if (mixedOutput !== expected || asyncOutput !== expected ||
    JSON.stringify(rows) !== before || !Object.isFrozen(rows) ||
    !rows.every(Object.isFrozen) || !Object.isFrozen(frozen)) throw Error('unexpected async output or mutation');

console.log(JSON.stringify({ synchronous, navigation, frozenResult, explicit, mutable,
    mixedOutput, asyncOutput, calls, emptyResult, rowData: JSON.parse(before) }));

if (false) {
    // @ts-expect-error Real arrays, not general iterables.
    renderArray(new Set([1]), value => String(value));
    // @ts-expect-error Array-like values remain outside the typed contract.
    renderList({ 0: 'a', length: 1 }, value => String(value));
    // @ts-expect-error The callback receives the actual readonly row type.
    renderArray(rows, (row: string) => row);
    // @ts-expect-error The inferred tuple member remains narrow.
    renderList(labels, (label: 'Guide') => label);
    // @ts-expect-error A callback cannot return an arbitrary number.
    renderArray(rows, row => row.id);
    // @ts-expect-error A callback cannot return a list of raw data.
    renderList(rows, row => [row]);
    // @ts-expect-error A callback cannot require an index argument.
    renderArray(rows, (row: Row, index: number) => String(index));
    // @ts-expect-error An async callback cannot guarantee a sync result.
    const wrong: string = renderList(rows, async row => String(row.id));
    // @ts-expect-error The mapper does not grant permission to mutate its item.
    renderArray(rows, row => { row.label = 'bad'; return 'x'; });
}
