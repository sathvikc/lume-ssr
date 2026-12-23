// Fictional local demo records, not an authentication implementation.
const carts = {
    a: [
        { id: 'tea"&', name: 'Tea & coffee <seasonal>', quantity: 2 },
        { id: 'glove', name: 'Protective gloves', quantity: 1 },
        { id: 'sample', name: '<img src=x onerror=alert(1)>', quantity: 1 }
    ],
    b: [
        { id: 'paper', name: 'Cleaning paper', quantity: 3 },
        { id: 'filter', name: 'Filter <fine>', quantity: 1 }
    ]
};

export function cartFor(cookie, query) {
    // Exact synthetic session token. Reject duplicate or unknown tokens.
    const entries = (cookie || '').split(';').map(value => value.trim())
        .filter(value => value.startsWith('demo_cart='));
    const token = entries.length === 1 ? entries[0].slice('demo_cart='.length) : '';
    if (!Object.hasOwn(carts, token)) return null;
    return {
        query,
        items: carts[token].filter(item => item.name.toLowerCase().includes(query.toLowerCase()))
    };
}
