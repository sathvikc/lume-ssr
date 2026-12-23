// Initially this is the only JavaScript the page downloads. The actual view
// and application logic are imported only when the native disclosure opens.
const details = document.querySelector('#cart');
const status = document.querySelector('#cart-status');
let controller;
let loading;
let revision = 0;

async function sync() {
    const current = ++revision;
    if (!details.open) {
        controller?.close();
        return;
    }
    try {
        loading ??= import('./' + details.dataset.module + '.mjs')
            .then(module => module.createController());
        controller = await loading;
        if (current === revision && details.open) controller.open();
    } catch {
        loading = undefined;
        if (current === revision && details.open) {
            status.textContent = 'Enhancement unavailable. Use the full cart page.';
        }
    }
}

details.addEventListener('toggle', sync);
if (details.open) sync();
window.addEventListener('pagehide', () => {
    ++revision;
    controller?.close();
});
window.addEventListener('pageshow', event => {
    if (event.persisted && details.open) sync();
});
