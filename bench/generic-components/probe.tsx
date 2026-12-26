import { h, renderToString, renderToStream, htmlResponse } from 'lume-ssr';

type Row = { id: number };
type Product = Row & { name: string; price: number };
const rows: Product[] = [{ id: 1, name: 'Tea & coffee', price: 4.5 }];
function List<T extends Row>({ rows, cell }: { rows: readonly T[]; cell: (row: T) => string }) {
    return <ul>{rows.map(row => <li>{cell(row)}</li>)}</ul>;
}
const props = { rows, cell: (row: Product) => row.name };
const expected = '<ul><li>Tea &amp; coffee</li></ul>';
// Four valid calls fail against the generic's bound rather than infer Product.
const checks = [
    h(List, props),
    await renderToString(List, props),
    await new Response(renderToStream(List, props, { progressive: false })).text(),
    await htmlResponse(List, { props, progressive: false }).text()
];
for (const actual of checks) if (await renderToString(actual) !== expected) throw Error('Unexpected HTML');

const formatters: { [K in keyof Product]: (value: Product[K]) => string } = {
    id: value => String(value),
    name: value => value,
    price: value => value.toFixed(2)
};
function Field<K extends keyof Product>({ field, value }: { field: K; value: NoInfer<Product[K]> }) {
    return <span>{formatters[field](value)}</span>;
}
// These four calls compile (the bound loses the field/value correlation),
// but the selected price formatter cannot handle the passed string.
const invalid = [
    () => h(Field, { field: 'price', value: 'wrong' }),
    () => renderToString(Field, { field: 'price', value: 'wrong' }),
    () => new Response(renderToStream(Field, { field: 'price', value: 'wrong' }, { progressive: false })).text(),
    () => htmlResponse(Field, { props: { field: 'price', value: 'wrong' }, progressive: false }).text()
];
for (const call of invalid) {
    let failure;
    try { await call(); } catch (error) { failure = error; }
    if (!(failure instanceof TypeError)) throw Error('Expected TypeError');
}
console.log('4 valid calls rendered exact HTML; 4 incorrectly accepted calls failed with TypeError');
