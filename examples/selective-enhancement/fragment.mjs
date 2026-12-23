import { createRequestController } from './controller.mjs';

export function createController() {
    return createRequestController({
        path: '/fragment/cart',
        async read(response) {
            if (!/^text\/html(?:;|$)/i.test(response.headers.get('content-type') || '') ||
                response.headers.get('x-cart-fragment') !== '1') {
                throw new TypeError('Expected cart fragment');
            }
            return response.text();
        },
        // This same-origin application endpoint owns the HTML trust boundary.
        apply(target, html) {
            target.innerHTML = html;
        }
    });
}
