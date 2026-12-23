# lume-ssr

Render a fragment or a complete HTML page from plain JavaScript or typed JSX.
Use the same function in a static build and a Fetch handler. Synchronous trees
render immediately. Async children resolve in order. The package has no
runtime or peer dependencies and ordinary rendering sends no browser code.

## Install and try

Use Node 18+ and ESM. The same packed package has been verified on Bun 1.5.0
and Deno 2.9.10; see [runtime portability](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/portability.md).

This development line uses pre-1.0 prereleases. Once a prerelease is
published, install its exact version rather than assuming the registry's
`latest` points to it. To try the current unpublished branch, run the ESM
example in the checkout or pack and install it in a separate project
(POSIX shell, from a clean directory):

```sh
git clone --branch evolution/standalone-ssr --single-branch https://github.com/sathvikc/lume-ssr.git
cd lume-ssr
node examples/standalone.mjs
tarball=$(npm pack --silent)
cd ..
mkdir lume-demo && cd lume-demo
npm init -y
npm pkg set type=module
npm install --offline --ignore-scripts --no-audit --no-fund "../lume-ssr/$tarball"
```

Put the following in `demo.mjs` in the consumer and run
`node demo.mjs`. No build step or runtime dependency beyond lume-ssr is
required.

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
console.log(await response.text());
```

Try the [standalone inventory application](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/inventory/README.md) for a
complete native search, form validation and POST/redirect/GET flow without
client JavaScript or a framework.

For a finite asynchronous inventory cursor, the [ordered report example](examples/ordered-report/README.md)
streams complete table rows as script-free HTML with application-owned
request lifetime and demand-driven Web Streams.

For a page that already has a JSON API, try the [typed shared cart example](examples/selective-enhancement/README.md).
It loads an enhancement on first open, keeps a native form fallback, and
compares reusing JSX in the browser with ordinary DOM or a server fragment.

Use `await` when a component may become async. A rejected rendered child rejects
the containing render. When status depends on successful rendering, await
the string before constructing the Response. A stream can fail after headers
are sent.

## JSX and TypeScript

JSX syntax needs a transform. In the ESM consumer, install TypeScript as a
development tool (TypeScript 5.4 or newer; `npm install --save-dev typescript@5.9.3`, the tested
compiler version) and put these options in `tsconfig.json`. This is optional;
the plain JavaScript example above needs no compiler. The emitted code imports
the included JSX runtime.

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
console.log(html);
```

Save this as `page.tsx`, run `npx tsc`, then `node page.js`.

JSX types are scoped to the selected runtime or classic factory. For existing
projects that used the global `JSX.Element` supplied by lume-ssr, switch to
`import type { Element } from 'lume-ssr'`. See the JSX setup in the bundled API
reference for classic JSX and projects using more than one JSX provider.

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
objects of user-selected attributes. Treat an iframe's `srcdoc` as trusted
HTML. Browsers parse the decoded attribute as a separate document.
Script and style bodies do not decode
HTML character references; prefer external assets, or explicit `raw()` for
audited static code only. Use `serializeState` for JSON data.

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
[stream policy and mixed rendering recipes](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/api-reference.md#stream-policy).

Pass a request signal as `htmlResponse(Page, { props, signal: req.signal })`
or `renderToStream(Page, props, { signal: req.signal })`. Abort errors the
body. Cancelling a reader stops output quietly. Pass a signal separately to
fetches or other cancellable application work, including buffered error
recovery. Reads limit output buffering and registered progressive recovery,
while components and buffered recovery still start eagerly. See [stream lifecycle](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/api-reference.md#stream-lifecycle).

### Documentation and examples

The online links below follow the current development branch, not the
historical default branch or a frozen release. For the exact installed
version, the package also includes the user guides in `docs/`,
`SECURITY.md`, `CHANGELOG.md`, and the two runnable ESM examples in
`examples/`. The source checkout contains the test runners, benchmarks and
decision history.

- [API reference](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/api-reference.md) and [security boundaries](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/SECURITY.md)
- [Element plugins and server integrations](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/extending.md)
- [Optional client behavior](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/client-hydration.md)
- [Runtime portability and native Fetch servers](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/portability.md)
- [Runnable ESM example](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/standalone.mjs) and [TSX package check](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/scripts/consumer/page.tsx)
- [Design decisions and verification](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/design/EVOLUTION.md)
- [Benchmarks](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/bench/README.md) and [contributing](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/CONTRIBUTING.md)

MIT
