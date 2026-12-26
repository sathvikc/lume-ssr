import { h, Fragment, createElement, renderToString, renderToStream, htmlResponse, sequenceResponse, type Child } from 'lume-ssr';
import { jsx } from 'lume-ssr/jsx-runtime';
import { jsxDEV } from 'lume-ssr/jsx-dev-runtime';

type Row = { id: number };
type Product = Row & { name: string; price: number };

const products: Product[] = [
    { id: 1, name: 'Tea & coffee', price: 4.5 },
    { id: 2, name: '<Seasonal>', price: 7 }
];

function List<T extends Row>({ rows, cell }: {
    rows: readonly T[];
    cell: (row: T) => string;
}) {
    return <ul>{rows.map(row => <li>{cell(row)}</li>)}</ul>;
}

const ProductList = List<Product>;
const props = { rows: products, cell: (row: Product) => row.name };
const expected = '<ul><li>Tea &amp; coffee</li><li>&lt;Seasonal&gt;</li></ul>';
const checks = [
    <List rows={products} cell={row => row.name} />,
    <List {...props} />,
    <List<Product> {...props} />,
    <ProductList {...props} />,
    List(props),
    h(ProductList, props),
    createElement(ProductList, props),
    jsx(ProductList, props),
    jsxDEV(ProductList, props),
    await renderToString(ProductList, props),
    await new Response(renderToStream(ProductList, props, { progressive: false })).text(),
    await htmlResponse(ProductList, { props, progressive: false }).text(),
    await htmlResponse(() => <List {...props} />, { progressive: false }).text(),
];
for (const value of checks) {
    if (await renderToString(value) !== expected) throw Error('Generic list output');
}

async function* openRows(signal: AbortSignal) {
    for (const row of products) {
        signal.throwIfAborted();
        yield row;
    }
}
const ordered = sequenceResponse(openRows, {
    before: () => <p>Products</p>,
    render: row => <List rows={[row]} cell={product => product.name} />
});
if (await ordered.text() !== '<p>Products</p><ul><li>Tea &amp; coffee</li></ul><ul><li>&lt;Seasonal&gt;</li></ul>') {
    throw Error('Generic ordered callback output');
}

const formatters: { [K in keyof Product]: (value: Product[K]) => string } = {
    id: value => String(value),
    name: value => value,
    price: value => value.toFixed(2)
};
function Field<K extends keyof Product>({ field, value }: {
    field: K;
    value: NoInfer<Product[K]>;
}) {
    return <span>{formatters[field](value)}</span>;
}
const Price = Field<'price'>;
for (const output of [<Field field="price" value={4.5} />, h(Price, { field: 'price', value: 4.5 }),
    await renderToString(Price, { field: 'price', value: 4.5 }),
    await htmlResponse(Price, { props: { field: 'price', value: 4.5 } }).text()]) {
    if (await renderToString(output) !== '<span>4.50</span>') throw Error('Generic field output');
}

function invalid() {
    // @ts-expect-error The JSX callback receives Product, not an unrelated object.
    <List rows={products} cell={row => row.missing} />;
    // @ts-expect-error Explicit generic type retains the required row shape.
    <List<Product> rows={[{ id: 1 }]} cell={row => row.name} />;
    // @ts-expect-error The specialized factory retains the row/callback correlation.
    h(ProductList, { rows: [{ id: 1 }], cell: props.cell });
    // @ts-expect-error Callback needs the selected row shape.
    createElement(ProductList, { rows: products, cell: (row: { label: string }) => row.label });
    // @ts-expect-error A specialized direct render requires its declared props.
    renderToString(ProductList);
    // @ts-expect-error The response's props do not lose the callback type.
    htmlResponse(ProductList, { props: { rows: products, cell: (row: { label: string }) => row.label } });
    // @ts-expect-error Ordered callback infers Product from the source.
    sequenceResponse(openRows, { render: row => <List rows={[row]} cell={product => product.missing} /> });
    // @ts-expect-error Ordinary TypeScript function inference also retains the correlation.
    Field({ field: 'price', value: 'wrong' });
    // @ts-expect-error The field determines the value type in JSX.
    <Field field="price" value="wrong" />;
    // @ts-expect-error Specialization retains that correlation for factories too.
    h(Price, { field: 'price', value: 'wrong' });
    // @ts-expect-error Direct render does not accept the wrong value either.
    renderToString(Price, { field: 'price', value: 'wrong' });
    // @ts-expect-error Specialization retains the field itself.
    htmlResponse(Price, { props: { field: 'name', value: 4.5 } });
    const Scalar = ({ children }: { children: string }) => <p>{children.toUpperCase()}</p>;
    // @ts-expect-error Generic type specialization does not bypass factory children normalization.
    h(Scalar, { children: 'text' });
    const RequiredKey = <T extends Row,>({ row, key }: { row: T; key: string }) => <p>{row.id}{key}</p>;
    // @ts-expect-error Automatic fallback cannot deliver a mandatory special key.
    createElement(RequiredKey<Product>, { row: products[0], key: 'key' });
    const Indexed = <T extends Row,>({ row }: { row: T; [attr: string]: unknown }) => <p>{row.id}</p>;
    // @ts-expect-error Indexed generic specialization still requires its named prop.
    <Indexed<Product> />;
    const Union = (p: { mode: 'one'; row: Product } | { mode: 'many'; rows: Product[] }) =>
        <p>{p.mode === 'one' ? p.row.name : p.rows.length}</p>;
    // @ts-expect-error Discriminated union branches remain distinct.
    h(Union, { mode: 'one', rows: products });
    const Text = ({ children }: { children: Child[] }) => <p>{children}</p>;
    <Text>text</Text>;
}
void invalid;
