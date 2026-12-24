# Lume-SSR

Lume-SSR turns JavaScript functions into HTML. Use it to generate static pages, return HTML from a web server, or render part of a page.

It works with plain JavaScript and JSX. The renderer has no runtime dependencies. Ordinary HTML rendering needs no browser JavaScript, and you do not need Lume.js.

## Install and try

You need Node.js 18 or later. This branch is not published yet. As of December 24, 2026, `npm install lume-ssr` with default npm settings installs the historical 1.0.0 release, which does not include this branch's typed JSX runtimes. To try the current branch instead, install a local package:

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

Save this as `demo.mjs` in the new project:

```js
import { h, renderToString } from 'lume-ssr';

function Greeting({ name }) {
    return h('p', null, 'Hello ', name);
}

console.log(await renderToString(Greeting, { name: 'A & B' }));
```

Run `node demo.mjs`. It prints:

```html
<p>Hello A &amp; B</p>
```

`h()` creates an HTML element or invokes a component. Text passed as children is escaped. Use `await` if the component might be asynchronous.

## Return a whole page

```js
import { h, renderDocument } from 'lume-ssr';

const page = await renderDocument({
    htmlAttrs: { 'data-theme': 'light' },
    head: h('title', null, 'My shop'),
    body: h('main', null, h('h1', null, 'My shop'))
});
console.log(page);
```

This produces a complete HTML document with a doctype, head and body. Write it to a file for a static site, or return it from your server. For a Fetch-based server such as Bun or Deno, `htmlResponse(Page, { props })` returns a standard `Response` for a component. See [server examples](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/portability.md).

## Use JSX (optional)

Install TypeScript as a development tool (`npm install --save-dev typescript@5.9.3`; TypeScript 5.4 or later is supported). Save these compiler options as `tsconfig.json`:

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

Save this as `page.tsx`:

```tsx
import { renderToString } from 'lume-ssr';

const Greeting = ({ name }: { name: string }) => <p>Hello {name}</p>;
console.log(await renderToString(<Greeting name="A & B" />));
```

Run `npx tsc`, then `node page.js`. The output is the same as the plain JavaScript example.

## What you can build

- [Static documentation site](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/static-docs/README.md): build three Markdown pages, shared navigation and a stylesheet, with no browser JavaScript. The example tools stay in the checkout.
- [Inventory app](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/inventory/README.md): search, submit a form, show validation errors and redirect to a receipt. No client JavaScript.
- [SQLite list](examples/sqlite-list/README.md): render a real local database list with independent missing-stock fallback and cooperative request cancellation (Node 22.13+).
- [Local edge Worker](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/edge-worker/README.md): compile a typed Fetch handler and test the installed package in workerd with Node compatibility disabled (no deployment).
- [Inline SVG and MathML report](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/foreign-content/README.md): render a chart, its data table and an equation with typed JSX, without a browser runtime (example tools stay in the checkout).
- [Ordered report](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/ordered-report/README.md): send a large table one complete row at a time using a web stream.
- [Cart preview](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/selective-enhancement/README.md): load optional browser behavior when a user opens the cart, while keeping a working native form.

Lume-SSR does not provide routing, data storage, authentication or a client-side UI runtime. Your application handles those jobs. You can add interactive behavior using ordinary DOM APIs or a library.

## Rendering safely

Pass untrusted text as element children. To render a text-only fragment, use `h(Fragment, null, text)` with `Fragment` imported from the package.

Root strings are treated as HTML, even after awaiting them. Do not put untrusted input in root strings, `raw()`, `dangerouslySetInnerHTML` or the document's string slots. Escaping attributes does not validate URLs, CSS, event handlers or an iframe's `srcdoc`. Use `serializeState()` for JSON embedded in a page. See the [security guide](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/SECURITY.md).

For ordinary HTML, render the whole page before responding. If you use `Suspense` with `renderToStream` or `htmlResponse`, slow regions can arrive separately. This mode adds inline scripts and temporary HTML markers. Set `progressive: false` to disable swaps when the page must work without scripts or inside table, select or SVG markup. For a nonce-based Content Security Policy (CSP), pass the request's fresh nonce and matching header. A failed stream may already have sent headers; render to a string first if the status depends on success.

## Documentation

- [API reference](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/api-reference.md): rendering functions, JSX setup, escaping, streams and error handling.
- [Plugins and server integrations](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/extending.md)
- [Optional browser behavior](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/client-hydration.md)
- [Runtime support and examples](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/portability.md)
- [Design history](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/design/EVOLUTION.md) and [benchmark methods](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/bench/README.md)

The [documentation website source and local build instructions](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/site/README.md) use Lume Docs as a separate build tool. The site is not deployed yet.

The links follow the development branch. Your installed package contains matching guides, examples, security notes and changelog.

## Version status

This branch uses ordinary 0.x development versions and has not been published. An older release exists on npm, so use the local package above rather than assuming npm's `latest` refers to this branch.

MIT
