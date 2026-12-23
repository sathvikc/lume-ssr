import { jsxToString } from 'jsx-async-runtime';
import { CartResults } from './jar-view.js';
import { createRequestController, readCart } from './controller.mjs';

export function createController() {
    return createRequestController({
        path: '/api/cart',
        async read(response) { return await jsxToString(CartResults(await readCart(response))); },
        apply(target, html) { target.innerHTML = html; }
    });
}
