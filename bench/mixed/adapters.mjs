export const engines = ['lume', 'react', 'preact', 'hono', 'kita'];

export async function load(name) {
    let element, finish;
    if (name === 'lume') {
        const { h, renderToString } = await import('lume-ssr');
        element = h; finish = renderToString;
    } else if (name === 'react') {
        element = (await import('react')).createElement;
        finish = (await import('react-dom/server')).renderToStaticMarkup;
    } else if (name === 'preact') {
        element = (await import('preact')).h;
        finish = (await import('preact-render-to-string')).renderToString;
    } else if (name === 'hono') {
        element = (await import('hono/jsx')).createElement;
        finish = value => value.toString();
    } else if (name === 'kita') {
        const { createElement } = await import('@kitajs/html');
        // Kita quotes attribute strings but does not preserve literal entity
        // spellings like &copy; without this extra ampersand encoding.
        // This measured adapter step is necessary for equal parsed semantics.
        const attrs = props => {
            if (!props) return null;
            const result = {};
            for (const [key, value] of Object.entries(props))
                result[key] = typeof value === 'string' ? value.replaceAll('&', '&amp;') : value;
            return result;
        };
        const factory = {
            el: (tag, props, ...children) => createElement(tag, attrs(props), ...children),
            text: (tag, props, value) => createElement(tag, { ...attrs(props), safe: true }, value)
        };
        return { factory, finish: value => value };
    } else throw Error('Unknown engine ' + name);
    return { factory: {
        el: (tag, props, ...children) => element(tag, props, ...children),
        text: (tag, props, value) => element(tag, props, value)
    }, finish };
}
