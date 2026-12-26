# Rendering HTML

Choose the output your application needs. All these APIs use the same element and component functions.

## Render a full page

```js
import { h, renderDocument } from 'lume-ssr';

const page = await renderDocument({
    head: h('title', null, 'Inventory'),
    body: h('main', null, h('h1', null, 'Inventory'))
});
console.log(page);
```

Write the returned string to a file or send it as an HTML response. If you need only a fragment, use `renderToString`.

## Read asynchronous data

```js
import { h, renderToString } from 'lume-ssr';

async function Stock({ load }) {
    const items = await load();
    return h('ul', null, items.map(name => h('li', null, name)));
}

console.log(await renderToString(Stock, {
    load: async () => ['Tea & coffee', 'Rice']
}));
```

Await the result before setting headers if a failure would change your status code.

## Return a Fetch response

```js
import { h, htmlResponse } from 'lume-ssr';

function Page({ path }) {
    return h('main', null, h('h1', null, path));
}
export function handler(request) {
    return htmlResponse(Page, {
        props: { path: new URL(request.url).pathname },
        signal: request.signal,
        progressive: false
    });
}
```

This returns a standard `Response`. Connect it to your own router or server. See [runtime portability](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/portability.md) for real Bun, Deno and local Worker examples.

## Stream or wait?

For independent slow sections, use [Suspense and renderToStream](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/api-streams.md#suspense). Pass the component function rather than a pre-rendered result so the renderer can register boundaries before streaming begins. The default progressive mode inserts markers and scripts to replace fallbacks.

When scripts or markers are unsuitable, set `progressive: false`. An ordered list or report can instead use [sequenceResponse](docs/api-streams.md#sequenceresponseopen-init) for a Fetch response or [renderSequence](docs/api-streams.md#rendersequenceopen-options) to send fully resolved fragments from a cooperative async iterator, or stream rows through a custom native Web Stream; see the [ordered report](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/ordered-report/README.md).

For strict Content Security Policy, use script-free resolved rendering, or pass a fresh request nonce and matching CSP header when enabling swaps. The [stream policy](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/api-streams.md#stream-policy) explains markup restrictions.

## SVG and MathML

Use ordinary HTML-parser names such as `viewBox` and `stroke-width`. Supply literal strings for SVG and MathML keyword attributes. The renderer preserves names; it does not sanitize SVG or infer namespace-specific values. See [inline SVG and MathML](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/api-elements.md#inline-svg-and-mathml).
