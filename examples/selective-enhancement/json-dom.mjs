import { createRequestController, readCart } from './controller.mjs';

// Baseline: native DOM can avoid an HTML sink and renderer payload, but must
// maintain equivalent markup separately from the server's template.
export function createController() {
    return createRequestController({
        path: '/api/cart',
        read: readCart,
        apply(target, { query, items }) {
            const count = document.createElement('p');
            count.textContent = items.length + (items.length === 1 ? ' item' : ' items') +
                (query ? ' for “' + query + '”' : '');
            const list = document.createElement('ul');
            for (const item of items) {
                const row = document.createElement('li');
                row.dataset.item = item.id;
                row.textContent = item.name + ' × ' + item.quantity;
                list.append(row);
            }
            target.replaceChildren(count, list);
        }
    });
}
