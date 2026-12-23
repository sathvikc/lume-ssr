import { renderToString } from 'lume-ssr/render';
import { CartResults } from './lume-view.js';
import { createRequestController, readCart } from './controller.mjs';

export function createController() {
    return createRequestController({
        path: '/api/cart',
        async read(response) {
            return await renderToString(CartResults, await readCart(response));
        },
        apply(target, html) {
            // Audited local component and narrow validated props. Not a
            // sanitizer or a Trusted Types bypass.
            target.innerHTML = html;
        }
    });
}
