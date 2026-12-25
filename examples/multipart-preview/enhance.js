const form = document.querySelector('#preview');
let busy = false;
form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    const submitter = event.submitter;
    try {
        // Include the actual submit button, and let the browser choose the boundary.
        const body = new FormData(form, submitter);
        if (submitter) submitter.disabled = true;
        const response = await fetch(form.action, { method: 'POST', body, redirect: 'error' });
        if (!response.headers.get('content-type')?.startsWith('text/html')) throw new Error('Unexpected response');
        const documentResult = new DOMParser().parseFromString(await response.text(), 'text/html');
        const result = documentResult.querySelector('#result');
        if (!result) throw new Error('No preview result');
        // Only accept this application's same-origin, escaped HTML response.
        document.querySelector('#result').replaceWith(document.importNode(result, true));
    } catch {
        document.querySelector('#result').textContent = 'Preview unavailable. Try again.';
    } finally {
        if (submitter) submitter.disabled = false;
        busy = false;
    }
});
