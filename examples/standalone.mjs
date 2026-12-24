// Run with Node 18+ directly, or copy into a project with lume-ssr installed.
import { h, renderDocument, renderToString, htmlResponse } from 'lume-ssr';

const records = [{ id: 1, name: 'Tea & coffee' }, { id: 2, name: '<Seasonal>' }];
const stock = new Map([[1, 12], [2, 0]]);

async function Row({ id, name }) {
    const count = await Promise.resolve(stock.get(id));
    return h('tr', null, h('th', { scope: 'row' }, name), h('td', null, count));
}

function Table() {
    return h('table', null,
        h('caption', null, 'Stock'),
        h('tbody', null, records.map(record => h(Row, record)))
    );
}

// The same component can serve a fragment or go into a complete document.
const partial = await htmlResponse(Table).text();
const page = await renderDocument({
    htmlAttrs: { 'data-theme': 'light' },
    bodyAttrs: { class: 'inventory' },
    head: h('title', null, 'Inventory'),
    body: h('main', null, h(Table))
});
if (!page.includes(partial) || partial !== await renderToString(Table)) {
    throw new Error('Inconsistent inventory output');
}
console.log(page);
