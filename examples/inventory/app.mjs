import { h, Fragment, renderDocument } from 'lume-ssr';

const stock = [
    { id: 'tea', name: 'Tea & coffee', available: 12 },
    { id: 'gloves', name: 'Protective gloves', available: 8 },
    { id: 'filter', name: 'Filter <fine>', available: 4 },
    { id: 'paper', name: 'Cleaning paper', available: 0 }
];

const css = `
:root { font: 100%/1.55 system-ui, sans-serif; color: #182b2a; background: #f6f8f5; }
body { max-width: 44rem; margin: auto; padding: 1rem; }
main { padding-block: 1rem; }
nav { display: flex; gap: 1rem; flex-wrap: wrap; }
a { color: #075c57; }
a:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible,
button:focus-visible { outline: 0.2rem solid #0a645d; outline-offset: 0.16rem; }
h1, h2 { line-height: 1.2; }
label { display: block; font-weight: 600; }
input, textarea, select, button { font: inherit; box-sizing: border-box; max-width: 100%; }
input, textarea, select { width: 100%; padding: .55rem; border: 1px solid #596b68; border-radius: .25rem; background: white; color: inherit; }
button { padding: .55rem .85rem; border: 0; border-radius: .25rem; background: #075c57; color: white; cursor: pointer; }
fieldset { min-width: 0; border: 0; padding: 0; margin: 0; }
form > div, fieldset > div { margin-block: 1rem; }
ul.items { list-style: none; padding: 0; }
.items li { padding: .85rem; margin-block: .55rem; background: white; border: 1px solid #ced8d2; border-radius: .25rem; display: flex; justify-content: space-between; flex-wrap: wrap; gap: .5rem; }
.error { color: #9b2424; }
.error-summary { border: 2px solid #9b2424; padding: .75rem; }
.error-summary h2 { margin-top: 0; }
[aria-invalid="true"] { border: 2px solid #9b2424; }
p, dd { overflow-wrap: anywhere; }
dt { font-weight: bold; }
dd { margin: 0 0 .6rem; white-space: pre-wrap; }
.skip { position: absolute; left: -10000px; }
.skip:focus { position: static; }
`;

const link = (href, text) => h('a', { href }, text);
const requestLink = id => '/request?' + new URLSearchParams({ item: id });
const itemById = id => stock.find(item => item.id === id);
const policy = "default-src 'none'; style-src 'self'; script-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

async function page(title, body, status = 200) {
    const html = await renderDocument({
        head: h(Fragment, null, h('title', null, title + ' | Workshop supplies'),
            h('link', { rel: 'stylesheet', href: '/styles.css' })),
        body: h('div', null,
            h('a', { class: 'skip', href: '#content' }, 'Skip to content'),
            h('header', null, h('nav', { 'aria-label': 'Main navigation' },
                link('/', 'Inventory'), link('/request', 'New request'))),
            h('main', { id: 'content', tabindex: -1 }, body),
            h('footer', null, h('p', null, 'Local demo using fictional stock. Requests are cleared when the server restarts.')))
    });
    return new Response(html, {
        status,
        headers: {
            'content-type': 'text/html; charset=utf-8',
            'content-security-policy': policy,
            'cache-control': 'no-store',
            'x-content-type-options': 'nosniff'
        }
    });
}

function Inventory({ query }) {
    const items = stock.filter(item => item.name.toLowerCase().includes(query.toLowerCase()));
    return h('section', null,
        h('h1', null, 'Workshop inventory'),
        h('p', null, 'Find a supply and create a request for review. This does not reserve stock.'),
        h('form', { action: '/', method: 'get', role: 'search' },
            h('div', null, h('label', { for: 'q' }, 'Search supplies'),
                h('input', { id: 'q', name: 'q', type: 'search', value: query, maxlength: 100 })),
            h('button', { type: 'submit' }, 'Search'), ' ', query && link('/', 'Clear search')),
        h('p', null, `${items.length} ${items.length === 1 ? 'supply' : 'supplies'} found`, query ? [' for “', query, '”'] : ''),
        h('ul', { class: 'items' }, items.map(item => h('li', null,
            h('div', null, h('strong', null, item.name), h('br'), `${item.available} available`),
            item.available ? link(requestLink(item.id), 'Request ' + item.name) : 'Out of stock')))
    );
}

const labels = { item: 'Supply', quantity: 'Quantity', note: 'Request note' };

function RequestForm({ values, errors = {} }) {
    const invalid = Object.keys(errors);
    const attrs = name => ({
        id: name, name,
        'aria-invalid': errors[name] ? 'true' : undefined,
        'aria-describedby': errors[name] ? name + '-error' : undefined
    });
    const message = name => errors[name] && h('p', { id: name + '-error', class: 'error' }, errors[name]);
    return h('section', null,
        h('h1', null, invalid.length ? 'Check your request' : 'New supply request'),
        invalid.length > 0 && h('section', { class: 'error-summary', 'aria-labelledby': 'error-heading' },
            h('h2', { id: 'error-heading' }, 'Correct these fields'),
            h('ul', null, invalid.map(name =>
                h('li', null, link('#' + name, labels[name] + ': ' + errors[name]))))),
        h('form', { method: 'post', action: '/request' },
            h('fieldset', null,
                h('legend', null, 'Request details'),
                h('div', null, h('label', { for: 'item' }, labels.item),
                    h('select', { ...attrs('item'), required: true },
                        h('option', { value: '', selected: !itemById(values.item) }, 'Select a supply'),
                        stock.map(item => h('option', {
                            value: item.id, selected: item.id === values.item, disabled: item.available === 0
                        }, item.name, ' — ', item.available, ' available'))),
                    message('item')),
                h('div', null, h('label', { for: 'quantity' }, labels.quantity),
                    h('input', { ...attrs('quantity'), type: 'number', min: 1, max: 99,
                        step: 1, required: true, value: values.quantity }),
                    message('quantity')),
                h('div', null, h('label', { for: 'note' }, labels.note + ' (optional)'),
                    h('textarea', { ...attrs('note'), rows: 3, maxlength: 160 }, values.note),
                    message('note'))),
            h('button', { type: 'submit' }, 'Submit request'), ' ', link('/', 'Cancel'))
    );
}

function Receipt({ item, quantity, note, id }) {
    return h('section', null,
        h('h1', null, 'Request recorded'),
        h('p', null, 'Request #', id, ' is ready for review. No stock was reserved.'),
        h('dl', null, h('dt', null, 'Supply'), h('dd', null, item.name),
            h('dt', null, 'Quantity'), h('dd', null, quantity),
            h('dt', null, 'Note'), h('dd', null, note || 'None')),
        link('/', 'Return to inventory'));
}

function validated(form) {
    const value = name => {
        const entries = form.getAll(name);
        return entries.length === 1 && typeof entries[0] === 'string' ? entries[0].trim() : '';
    };
    const values = { item: value('item'), quantity: value('quantity'), note: value('note') };
    const errors = {};
    const item = itemById(values.item);
    if (!item?.available || form.getAll('item').length !== 1) errors.item = 'Choose a supply that is available.';
    if (!/^[1-9][0-9]?$/.test(values.quantity) || form.getAll('quantity').length !== 1) {
        errors.quantity = 'Enter a whole number from 1 to 99.';
    } else if (item && Number(values.quantity) > item.available) {
        errors.quantity = `Only ${item.available} are available.`;
    }
    if (values.note.length > 160 || form.getAll('note').length > 1) errors.note = 'Use at most 160 characters in one note.';
    return { values, errors, item };
}

const notFound = () => page('Not found', [h('h1', null, 'Page not found'), link('/', 'Return to inventory')], 404);

// Application state belongs to the handler, not to renderer or plugin globals.
export function createInventoryHandler() {
    const receipts = new Map();
    let nextId = 1;
    const route = async request => {
        const url = new URL(request.url);
        const method = request.method;
        const receipt = /^\/receipt\/([1-9][0-9]*)$/.exec(url.pathname);
        const allowed = url.pathname === '/request' ? ['GET', 'HEAD', 'POST'] :
            url.pathname === '/' || url.pathname === '/styles.css' || receipt ? ['GET', 'HEAD'] : [];
        if (!allowed.length) return notFound();
        if (!allowed.includes(method)) return new Response('Method not allowed', {
            status: 405, headers: { allow: allowed.join(', ') }
        });

        if (url.pathname === '/styles.css') return new Response(css, {
            headers: { 'content-type': 'text/css; charset=utf-8', 'x-content-type-options': 'nosniff' }
        });
        if (url.pathname === '/') {
            const query = (url.searchParams.get('q') || '').slice(0, 100).trim();
            return page('Inventory', h(Inventory, { query }));
        }
        if (receipt) {
            const record = receipts.get(receipt[1]);
            return record ? page('Request recorded', h(Receipt, record)) : notFound();
        }
        if (method === 'GET' || method === 'HEAD') {
            return page('New request', h(RequestForm, {
                values: { item: url.searchParams.get('item') || '', quantity: '1', note: '' }
            }));
        }

        if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('content-type') || '')) {
            return page('Unsupported form', [h('h1', null, 'Unsupported form'), link('/request', 'Try again')], 415);
        }
        // The demo server is loopback-only and accepts small local forms.
        const text = await request.text();
        if (text.length > 4096) return page('Form too large', h('h1', null, 'Form too large'), 413);
        const { values, errors, item } = validated(new URLSearchParams(text));
        if (Object.keys(errors).length) {
            return page('Check your request', h(RequestForm, { values, errors }), 422);
        }
        const id = String(nextId++);
        receipts.set(id, { id, item, quantity: Number(values.quantity), note: values.note });
        // POST/redirect/GET: refreshing the receipt does not repeat the POST.
        return new Response(null, { status: 303, headers: {
            location: '/receipt/' + id, 'cache-control': 'no-store'
        } });
    };
    return async request => {
        const response = await route(request);
        // HEAD uses the same status and headers as GET, without a body.
        return request.method === 'HEAD' ? new Response(null, {
            status: response.status, headers: response.headers
        }) : response;
    };
}
