// Initially this is the only JavaScript the page downloads. The actual view
// and application logic are imported only when the native disclosure opens.
const details = document.querySelector('#cart');
const status = document.querySelector('#cart-status');
let controller;
let loading;
let revision = 0;
let suspended = false;

async function sync() {
    const current = ++revision;
    if (suspended || !details.open) {
        controller?.close();
        return;
    }
    try {
        loading ??= import('./' + details.dataset.module + '.mjs')
            .then(module => module.createController());
        controller = await loading;
        if (current === revision && details.open && !suspended) controller.open();
    } catch {
        loading = undefined;
        if (current === revision && details.open && !suspended) {
            status.textContent = 'Enhancement unavailable. Use the full cart page.';
        }
    }
}

// A toggle event may coalesce close/reopen into one final open notification.
// Attribute mutation records retain both boolean transitions. Clear an old
// preview at the microtask checkpoint (before rendering), not synchronously
// within the application's own attribute-setting JavaScript.
new MutationObserver(records => {
    const states = records.map(record => record.oldValue !== null);
    states.push(details.open);
    let changed = false;
    let closed = false;
    for (let i = 1; i < states.length; i++) {
        if (states[i] !== states[i - 1]) {
            changed = true;
            if (!states[i]) closed = true;
        }
    }
    if (!changed) return;
    if (closed && details.open) {
        ++revision;
        controller?.close();
    }
    sync();
}).observe(details, { attributes: true, attributeFilter: ['open'], attributeOldValue: true });

if (details.open) sync();
window.addEventListener('pagehide', () => {
    suspended = true;
    ++revision;
    controller?.close();
});
window.addEventListener('pageshow', event => {
    suspended = false;
    if (event.persisted && details.open) sync();
});
