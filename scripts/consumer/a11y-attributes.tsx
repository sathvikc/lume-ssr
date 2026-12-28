import { h, enableA11yWarnings, disableA11yWarnings, renderToString } from 'lume-ssr';

const absent: string | undefined = undefined;
const image = '/pixel.svg';
const frame = '/frame';

const cases = [
    ['img-undefined', 'alt', () => <img id="img-undefined" src={image} alt={absent} />],
    ['img-null', 'alt', () => h('img', { id: 'img-null', src: image, alt: null })],
    ['img-false', 'alt', () => h('img', { id: 'img-false', src: image, alt: false })],
    ['img-inherited', 'alt', () => h('img', Object.assign(Object.create({ alt: 'Inherited' }), { id: 'img-inherited', src: image }))],
    ['img-hidden-prop', 'alt', () => h('img', Object.defineProperty({ id: 'img-hidden-prop', src: image }, 'alt', { value: 'Not enumerable' }))],
    ['img-upper-tag', 'alt', () => h('IMG', { id: 'img-upper-tag', src: image })],
    ['img-upper-attr', 'alt', () => <img id="img-upper-attr" src={image} ALT="Uppercase label" />],
    ['img-empty', 'alt', () => <img id="img-empty" src={image} alt="" />],
    ['img-label', 'alt', () => <img id="img-label" src={image} alt={'Tea & <coffee>'} />],
    ['frame-undefined', 'title', () => <iframe id="frame-undefined" src={frame} title={absent} />],
    ['frame-null', 'title', () => h('iframe', { id: 'frame-null', src: frame, title: null })],
    ['frame-false', 'title', () => h('iframe', { id: 'frame-false', src: frame, title: false })],
    ['frame-upper-tag', 'title', () => h('IFRAME', { id: 'frame-upper-tag', src: frame })],
    ['frame-upper-attr', 'title', () => <iframe id="frame-upper-attr" src={frame} TITLE="Stock chart" />],
    ['link-undefined', 'href', () => <a id="link-undefined" href={absent}>Missing link destination</a>],
    ['link-null', 'href', () => h('a', { id: 'link-null', href: null }, 'Missing link destination')],
    ['link-false', 'href', () => h('a', { id: 'link-false', href: false }, 'Missing link destination')],
    ['link-upper-tag', 'href', () => h('A', { id: 'link-upper-tag' }, 'Missing link destination')],
    ['link-upper-attr', 'href', () => <a id="link-upper-attr" HREF="#target">Real link</a>],
    ['link-empty', 'href', () => <a id="link-empty" href="">Empty URL link</a>],
] as const;

export async function probe() {
    const elements = [];
    const warnings: Record<string, string[]> = {};
    const attrs: Record<string, string> = {};
    for (const [id, attr, render] of cases) {
        const messages: string[] = [];
        enableA11yWarnings(message => messages.push(message));
        try { elements.push(await renderToString(render())); }
        finally { disableA11yWarnings(); }
        warnings[id] = messages;
        attrs[id] = attr;
    }
    // Native controls and ARIA keyword values remain browser-owned.
    const widgets = await renderToString(<section>
        <details id="disclosure"><summary>Details</summary><p>Native details content</p></details>
        <button id="popover-trigger" popovertarget="popover">Open information</button>
        <div id="popover" popover="auto">Native popover content</div>
        <button id="state" aria-pressed={false}>Saved</button>
        <div role="checkbox" aria-checked="mixed">Mixed state</div>
        <svg viewBox="0 0 10 10" aria-hidden={true}><title>Decorative icon</title><circle cx={5} cy={5} r={3} /></svg>
    </section>);
    const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Attribute audit</title></head><body>' +
        '<button id="start">Start</button>' + elements.filter((_, i) => cases[i][0].startsWith('link')).join('') +
        '<button id="end">End</button><p id="target">Target</p>' +
        elements.filter((_, i) => !cases[i][0].startsWith('link')).join('') + widgets + '</body></html>';
    return { html, warnings, attrs };
}

// Keep the historical attribute probe unchanged. The new diagnostic checks
// run separately through actual classic/automatic/development JSX.
export async function tabindexProbe() {
    const render = () => <main>
        <button TABINDEX={3}>Positive</button>
        <button tabIndex="4more">Parsed positive</button>
        <button tabindex="0x10">Parsed zero</button>
    </main>;
    const disabled = await renderToString(render());
    const warnings: string[] = [];
    enableA11yWarnings(message => warnings.push(message));
    try { return { disabled, enabled: await renderToString(render()), warnings }; }
    finally { disableA11yWarnings(); }
}

export async function iframeTitleProbe() {
    const render = () => <main>
        <iframe src={frame} title="" />
        <iframe src={frame} title={'  '} />
        <iframe src={frame} TITLE="Stock chart" />
        {h('iframe', { src: frame, title: true })}
        {h('iframe', { src: frame, TITLE: '', title: 'Late title' })}
        <iframe src={frame} aria-label="Stock chart" />
    </main>;
    const disabled = await renderToString(render());
    const warnings: string[] = [];
    enableA11yWarnings(message => warnings.push(message));
    try { return { disabled, enabled: await renderToString(render()), warnings }; }
    finally { disableA11yWarnings(); }
}

export async function setterOnlyProbe() {
    let reads = 0;
    const absent = () => { throw Error('setter was called'); };
    const render = () => <main>
        {h('img', { src: image, set ALT(_value: unknown) { absent(); } })}
        {h('img', { src: image, set ALT(_value: unknown) { absent(); }, alt: '' })}
        {h('a', { set HREF(_value: unknown) { absent(); } }, 'Placeholder')}
        {h('a', { set HREF(_value: unknown) { absent(); }, href: '#target' }, 'Link')}
        {h('div', { set TABINDEX(_value: unknown) { absent(); }, tabindex: 4 })}
        {h('div', { set TABINDEX(_value: unknown) { absent(); }, tabindex: -1 })}
        {h('span', { set ONCLICK(_value: unknown) { absent(); }, onclick: 'return true' }, 'Action')}
        {h('span', { set ONCLICK(_value: unknown) { absent(); }, onclick: () => {} }, 'Text')}
        {h('div', { get TABINDEX() { reads++; return undefined; }, tabindex: 5 })}
    </main>;
    const disabled = await renderToString(render());
    const warnings: string[] = [];
    enableA11yWarnings(message => warnings.push(message));
    try { return { disabled, enabled: await renderToString(render()), warnings, reads }; }
    finally { disableA11yWarnings(); }
}
