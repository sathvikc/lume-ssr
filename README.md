# lume-ssr

Render a fragment or a complete HTML page from plain JavaScript or typed JSX.
Use the same function in a static build and a Fetch handler. Synchronous trees
render immediately. Async children resolve in order. The package has no
runtime or peer dependencies and ordinary rendering sends no browser code.

## Try this branch

Use Node 18+ and ESM. The same packed package has been verified on Bun 1.5.0
and Deno 2.9.10; see [runtime portability](docs/portability.md).
This is a prerelease line. The registry's historical
`latest` is different. From this checkout, run `node examples/standalone.mjs`
directly or use `npm pack` and install the resulting local tarball in your app.

```js
import { h, htmlResponse, renderDocument, renderToString } from 'lume-ssr';

const Stock = ({ items }) => h('ul', null,
    items.map(async item => h('li', null, await item))
);

const props = { items: ['Tea & coffee', Promise.resolve('<Seasonal>')] };
const fragment = await renderToString(Stock, props);
// <ul><li>Tea &amp; coffee</li><li>&lt;Seasonal&gt;</li></ul>

const page = await renderDocument({
    head: h('title', null, 'Stock'),
    body: h(Stock, props)
});

// In a Fetch handler, return the fragment as a Response.
const response = htmlResponse(Stock, { props });
```

Try the [standalone inventory application](examples/inventory/README.md) for a
complete native search, form validation and POST/redirect/GET flow without
client JavaScript or a framework.

Use `await` when a component may become async. A rejected child rejects
the containing render. When status depends on successful rendering, await
the string before constructing the Response. A stream can fail after headers
are sent.

## JSX and TypeScript

JSX syntax needs a transform. For TypeScript in an ESM project, use these
compiler options. The emitted code imports the included JSX runtime.

```json
{
  "compilerOptions": {
    "module": "NodeNext",
    "target": "ES2022",
    "jsx": "react-jsx",
    "jsxImportSource": "lume-ssr",
    "strict": true
  }
}
```

```tsx
import { renderToString } from 'lume-ssr';

const Greeting = ({ name }: { name: string }) => <p>Hello {name}</p>;
const html = await renderToString(<Greeting name="A & B" />);
```

## Where text belongs

**Pass data as element or Fragment children.** Strings there are escaped,
including inside arrays and promises. For a text-only fragment, use
`renderToString(h(Fragment, null, text))` with `Fragment` imported from
`lume-ssr`. To compose markup inside another element, keep the element
value. A final serialized string used as a child will be escaped again.

**Root strings are trusted HTML.** This includes strings returned by root
functions, root arrays, `htmlResponse`, `renderToStream`, `renderArray`
callbacks and the `head`, `body`, `scripts` slots of `renderDocument`.
The same rules apply after awaiting. Never send untrusted text directly to
these positions, `raw` or `dangerouslySetInnerHTML`. Specify props yourself.
HTML escaping cannot validate URLs, CSS, handlers, script contents or whole
objects of user-selected attributes. Use `serializeState` for JSON data.

## Streaming and extensions

`htmlResponse` and `renderToStream` wait for the complete tree unless
you register out-of-order `Suspense` boundaries. Progressive swaps add inline
scripts and a temporary `div`. For a page that must work without JavaScript
or uses restricted HTML contexts (table rows, select options, SVG or an
authored inert `<template>`), pass the component function with
`{ progressive: false }`:

```js
const response = htmlResponse(Stock, { props, progressive: false });
```

The renderer then delivers fully resolved HTML in one chunk without generating
swap scripts. For progressive HTML under a nonce-based CSP, pass the fresh
request nonce as `{ nonce }` and set the matching CSP header on the response.
Do not put per-request nonces in global plugins. See the
[stream policy and mixed rendering recipes](docs/api-reference.md#stream-policy).

Pass a request signal as `htmlResponse(Page, { props, signal: req.signal })`
or `renderToStream(Page, props, { signal: req.signal })`. Abort errors the
body. Cancelling a reader stops output quietly. Pass a signal separately to
fetches or other cancellable application work, including buffered error
recovery. Reads limit output buffering and registered progressive recovery,
while components and buffered recovery still start eagerly. See [stream lifecycle](docs/api-reference.md#stream-lifecycle).

- [API reference](docs/api-reference.md) and [security boundaries](SECURITY.md)
- [Element plugins and server integrations](docs/extending.md)
- [Optional client behavior](docs/client-hydration.md)
- [Runtime portability and native Fetch servers](docs/portability.md)
- [Runnable ESM example](examples/standalone.mjs) and [TSX package check](scripts/consumer/page.tsx)
- [Design decisions and verification](docs/design/EVOLUTION.md)
- [Benchmarks](bench/README.md) and [contributing](CONTRIBUTING.md)

MIT
