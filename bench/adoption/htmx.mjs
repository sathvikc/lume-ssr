import htmx from './vendor/htmx.esm.js';

export function createController() {
    const details = document.querySelector('#cart');
    const form = document.querySelector('#cart-filter');
    const results = document.querySelector('#cart-results');
    const status = document.querySelector('#cart-status');
    let active;
    let valid = false;
    function clearResults() {
        const placeholder = document.createElement('p');
        placeholder.textContent = 'View the cart to check its current contents.';
        results.replaceChildren(placeholder);
    }
    for (const [attribute, value] of Object.entries({
        'hx-get': '/fragment/cart', 'hx-target': '#cart-results',
        'hx-swap': 'innerHTML', 'hx-sync': 'this:replace', 'hx-trigger': 'submit'
    })) form.setAttribute(attribute, value);

    form.addEventListener('htmx:beforeRequest', event => {
        active = event.detail.xhr;
        valid = false;
        results.setAttribute('aria-busy', 'true');
        status.textContent = 'Loading cart…';
    });
    document.body.addEventListener('htmx:beforeSwap', event => {
        if (event.detail.target !== results) return;
        if (event.detail.xhr !== active || !details.open) {
            event.detail.shouldSwap = false;
            return;
        }
        const xhr = event.detail.xhr;
        valid = xhr.status === 200 &&
            /^text\/html(?:;|$)/i.test(xhr.getResponseHeader('content-type') || '') &&
            xhr.getResponseHeader('x-cart-fragment') === '1';
        if (!valid) event.detail.shouldSwap = false;
        if (xhr.status === 401 || xhr.status === 403) clearResults();
    });
    form.addEventListener('htmx:afterRequest', event => {
        if (event.detail.xhr !== active || !details.open) return;
        results.removeAttribute('aria-busy');
        status.textContent = valid ? 'Cart up to date.' : 'Could not load cart. Retry or view the full cart page.';
    });
    htmx.process(form);
    return {
        open() { htmx.trigger(form, 'submit'); },
        close() {
            active = undefined;
            htmx.trigger(form, 'htmx:abort');
            results.removeAttribute('aria-busy');
            status.textContent = '';
            clearResults();
        }
    };
}
