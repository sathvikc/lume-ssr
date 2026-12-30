<div align="center">
  <h3>Lume SSR</h3>
  <p>Render HTML strings and Fetch responses from plain JavaScript functions or typed JSX. No runtime dependencies, no required browser JavaScript.</p>
  <p>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
    &nbsp;
    <a href="https://www.npmjs.com/package/lume-ssr"><img src="https://img.shields.io/npm/v/lume-ssr/next.svg?label=npm%40next" alt="npm next"></a>
    &nbsp;
    <a href="package.json"><img src="https://img.shields.io/badge/runtime%20dependencies-0-brightgreen.svg" alt="0 runtime dependencies"></a>
    &nbsp;
    <a href="package.json"><img src="https://img.shields.io/badge/node-%3E%3D18-blue.svg" alt="Node 18 or later"></a>
  </p>
</div>

---

Lume SSR turns functions into HTML. A component is a plain function that returns markup, and the renderer escapes text for you. Use it inside an existing server, a Worker or a static site generator. It needs no build step, no browser runtime and no Lume.js.

## Example

```js
import { h, renderToString } from 'lume-ssr';

const Greeting = ({ name }) => h('p', null, 'Hello ', name);
console.log(await renderToString(Greeting, { name: 'A & B' }));
```

Output: `<p>Hello A &amp; B</p>`. Text children are escaped, so user data can't inject markup.

## Install

```bash
npm install lume-ssr@next
```

The standalone 0.x line is published under the `next` tag. A plain `npm install lume-ssr` still resolves to the older 1.0.0 release, which is a different codebase. It needs Node.js 18 or later; the same package also runs on Bun, Deno and Workers.

| Import | Contains |
|--------|----------|
| `lume-ssr` | `h`, `Fragment`, `renderToString`, `renderDocument`, `renderToStream`, `htmlResponse`, `renderSequence`, `sequenceResponse`, `Suspense`, `raw`, `escapeHtml`, `serializeState`, plugins and the other helpers. |
| `lume-ssr/jsx-runtime`, `lume-ssr/jsx-dev-runtime` | The automatic JSX runtime, for `"jsx": "react-jsx"` with `"jsxImportSource": "lume-ssr"`. |
| `lume-ssr/jsx` | `h`, `Fragment` and `renderChildren` only. |
| `lume-ssr/render` | `renderToString`, `renderArray`, `renderDocument` and `serializeState`, with no streaming code. |
| `lume-ssr/utils` | Escaping and attribute helpers: `escapeHtml`, `raw`, `SafeString`, `formatAttributes`, `formatStyle`, `isSelfClosing`, `camelToKebab`. |

## A little more

A full page from trusted slots, with async data:

```js
import { h, renderDocument, renderToString } from 'lume-ssr';

const List = async () => {
  const items = await Promise.resolve(['Tea', 'Rice']);
  return h('ul', null, items.map(item => h('li', null, item)));
};

const html = await renderDocument({
  head: '<title>Pantry</title>',
  body: await renderToString(List),
});
```

A streamed Fetch response for any server that speaks web `Response`, such as Hono, Workers, Bun or Deno:

```js
import { h, htmlResponse } from 'lume-ssr';

const Page = ({ user }) => h('main', null, h('h1', null, 'Hello ', user));
export default { fetch: () => htmlResponse(Page, { props: { user: 'Ada' } }) };
```

Ordered rows from a database cursor, one chunk per row as the client reads:

```js
import { h, sequenceResponse } from 'lume-ssr';

const response = sequenceResponse(() => db.rows(), {
  render: row => h('tr', null, h('td', null, row.name)),
});
```

Root strings and `raw()` are trusted markup. Pass untrusted text as children, and read the [security guide](SECURITY.md) before using raw HTML or interpreted attribute values such as URLs.

## Examples

| Example | What it shows |
| --- | --- |
| [Inventory](examples/inventory/README.md) | Search, forms and validation without browser scripts. |
| [SQLite list](examples/sqlite-list/README.md) | Server-rendered data with a missing-stock fallback. |
| [Ordered report](examples/ordered-report/README.md) | Stream table rows in order as data arrives. |
| [Cart](examples/selective-enhancement/README.md) | Optional client enhancement over a native form. |
| [Static docs](https://github.com/sathvikc/lume-ssr/blob/main/examples/static-docs/README.md) | Markdown pages with shared navigation. |

[All examples](https://github.com/sathvikc/lume-ssr/blob/main/site/content/examples.md) include Express, Fastify, Hono, Workers, HTTP/2 and inline SVG/MathML. They run locally; they are not hosted demos.

## Documentation

The guides are Markdown in this repository, so you can read them on GitHub. Good places to start:

- [Documentation index](docs/README.md)
- [Quick start](https://github.com/sathvikc/lume-ssr/blob/main/site/content/quickstart.md)
- [Rendering HTML](https://github.com/sathvikc/lume-ssr/blob/main/site/content/rendering.md)
- [API reference](docs/api-reference.md)
- [Use an existing server](docs/portability.md)
- [Plugins](docs/extending.md) and [optional browser code](docs/client-hydration.md)
- [Security](SECURITY.md)

Lume SSR renders HTML. Your app owns routing, data, authentication and browser behaviour.

## Contributing

See [CONTRIBUTING.md](https://github.com/sathvikc/lume-ssr/blob/main/CONTRIBUTING.md).

## License

MIT © [Sathvik C](https://github.com/sathvikc)
