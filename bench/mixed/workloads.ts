// Common typed markup specification, not an engine-specific optimized template.
export type Attributes = Record<string, string | boolean>;
export type Child<T> = T | null | Child<T>[];
export interface Factory<T> {
    el(tag: string, attrs: Attributes | null, ...children: Child<T>[]): T;
    text(tag: string, attrs: Attributes | null, value: string): T;
}
export type Workload = 'docs' | 'inventory' | 'sparse' | 'dense';
export const variants = 8;
export const workloads: Workload[] = ['docs', 'inventory', 'sparse', 'dense'];
export const pagesPerBatch = { docs: 1000, inventory: 600, sparse: 800, dense: 200 };
const versions = ['0.6', '0.7', '0.8', '1.0', '1.1', '1.2', '2.0', '2.1'];
const sections = ['Install', 'Quick start', 'Options', 'Server setup', 'Errors', 'Examples'];
const annotations = [
    'Use ordinary HTML and predictable options. The server owns data access.',
    'Pass a signal to unfinished work so a disconnected reader can stop.',
    'Rendered data stays text, including quotes, separators and angle brackets.',
    'Build a complete document before selecting a status if no scripts are enabled.'
];
interface Stock { name: string; available: boolean; amount: number; category: string; note: string; }
const inventories: Stock[][] = versions.map((_, variant) => Array.from({ length: 24 }, (_, index) => ({
    name: 'Stock ' + (index + 1) + (index % 5 === 0 ? ' <safe> & "tea"\' &copy;' : ' workshop'),
    available: (index + variant) % 3 !== 0,
    amount: ((index * 13 + variant * 7) % 37),
    category: ['Kitchen', 'Office & desk', 'Tools <small>'][index % 3],
    note: index % 4 === 0 ? '<img src="/unwanted"> & "check"\' &amp;' : 'Batch ' + (variant + 1)
})));
const clean = 'Readable server content with Unicode café 日本語 🌱 and ordinary words. ';
const sparseText = versions.map((version, variant) => {
    const content = clean.repeat(470 + variant);
    const at = 911 + variant * 137;
    return content.slice(0, at) + ' & <draft> "' + version + '"\' ' + content.slice(at);
});
const denseText = versions.map((version, variant) =>
    ('value <tag attr="a&b"> \'' + version + '\' 日本語 🌱 > ').repeat(630 + variant));

function docs<T>({ el, text }: Factory<T>, variant: number) {
    const version = versions[variant];
    return el('main', { id: 'guide', 'data-version': version },
        el('nav', { 'aria-label': 'Guide navigation' }, el('ul', null, sections.map((section, index) =>
            el('li', null, text('a', { href: '#s-' + index }, section))))),
        el('article', null, text('h1', null, 'Documentation ' + version),
            text('p', null, 'An independent renderer for HTML & JSX.'),
            sections.map((section, index) => el('section', { id: 's-' + index },
                text('h2', null, section),
                annotations.map((paragraph, i) => text('p', { 'data-part': String(i) },
                    paragraph + (i === 2 ? ' Example: <sample> & "quoted"\'.' : ''))),
                el('pre', null, text('code', null,
                    'const page = render(<Page version="' + version + '" />);\n// ' + section + ' & more')),
                index % 2 === variant % 2 ? text('aside', { role: 'note' }, 'Use a trusted local example.') : null
            ))),
        text('footer', null, 'End of guide ' + version));
}

function inventory<T>({ el, text }: Factory<T>, variant: number) {
    return el('main', { id: 'inventory', 'data-version': versions[variant] },
        text('h1', null, 'Workshop inventory'),
        text('p', null, 'Supply status & availability'),
        el('table', { 'aria-label': 'Stock list' },
            text('caption', null, 'Live stock'),
            el('thead', null, el('tr', null, ['Item', 'Category', 'Stock', 'Notes', 'Action'].map(label =>
                text('th', { scope: 'col' }, label)))),
            el('tbody', null, inventories[variant].map((row, index) =>
                el('tr', { 'data-row': String(index), 'data-label': row.name },
                    text('th', { scope: 'row' }, row.name),
                    text('td', null, row.category),
                    el('td', null, text('span', { 'data-state': row.available ? 'available' : 'unavailable' },
                        row.available ? String(row.amount) : 'Out of stock'),
                        row.available && row.amount < 5 ? text('small', null, 'Low stock') : null),
                    text('td', { title: row.note }, row.note),
                    el('td', null, text('button', { type: 'button', disabled: !row.available }, 'Request'))
                )))),
        el('hr', null), text('footer', null, '24 supplies'));
}

function article<T>({ el, text }: Factory<T>, variant: number, dense: boolean) {
    return el('main', { id: 'article', 'data-version': versions[variant] },
        text('h1', null, 'Report ' + versions[variant]),
        el('article', null, text('p', { title: 'Example <label> & "quoted"\'' },
            dense ? denseText[variant] : sparseText[variant])),
        text('footer', null, 'End & summary'));
}

export function render<T>(factory: Factory<T>, workload: Workload, variant: number): T {
    switch (workload) {
        case 'docs': return docs(factory, variant);
        case 'inventory': return inventory(factory, variant);
        case 'sparse': return article(factory, variant, false);
        case 'dense': return article(factory, variant, true);
    }
}
