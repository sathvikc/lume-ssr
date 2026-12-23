// App-owned request lifecycle, not a renderer feature. No global request or
// user state is held by Lume-SSR.
export function createRequestController({ path, read, apply }) {
    const details = document.querySelector('#cart');
    const form = document.querySelector('#cart-filter');
    const results = document.querySelector('#cart-results');
    const status = document.querySelector('#cart-status');
    let sequence = 0;
    let pending;

    function clearResults() {
        const placeholder = document.createElement('p');
        placeholder.textContent = 'View the cart to check its current contents.';
        results.replaceChildren(placeholder);
    }

    async function update() {
        const current = ++sequence;
        pending?.abort();
        const controller = new AbortController();
        pending = controller;
        results.setAttribute('aria-busy', 'true');
        status.textContent = 'Loading cart…';
        try {
            const query = new URLSearchParams(new FormData(form));
            const response = await fetch(path + '?' + query, {
                credentials: 'same-origin',
                redirect: 'error',
                signal: controller.signal
            });
            if (!response.ok) {
                if ((response.status === 401 || response.status === 403) && current === sequence && details.open) clearResults();
                throw new Error('Cart unavailable');
            }
            const value = await read(response);
            // A result can resolve after close, or after a newer request,
            // even if cancellation was ignored.
            if (current !== sequence || !details.open) return;
            apply(results, value);
            status.textContent = 'Cart up to date.';
        } catch {
            if (current === sequence && details.open) {
                status.textContent = 'Could not load cart. Retry or view the full cart page.';
            }
        } finally {
            if (current === sequence) results.removeAttribute('aria-busy');
        }
    }

    function close() {
        ++sequence;
        pending?.abort();
        pending = undefined;
        results.removeAttribute('aria-busy');
        status.textContent = '';
        clearResults();
    }

    form.addEventListener('submit', event => {
        if (!details.open) return;
        event.preventDefault();
        update();
    });
    return { open: update, close };
}

export async function readCart(response) {
    if (!/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '')) {
        throw new TypeError('Expected cart JSON');
    }
    const value = await response.json();
    if (!value || typeof value.query !== 'string' || !Array.isArray(value.items) ||
        !value.items.every(item => item && typeof item.id === 'string' &&
            typeof item.name === 'string' && Number.isSafeInteger(item.quantity) && item.quantity > 0)) {
        throw new TypeError('Invalid cart payload');
    }
    return { query: value.query, items: value.items.map(({ id, name, quantity }) => ({ id, name, quantity })) };
}
