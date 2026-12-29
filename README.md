# Lume SSR

Render HTML from JavaScript or typed JSX. Use it in an existing server or static site generator. No runtime dependencies, no required browser JavaScript, and no Lume.js required.

## Example

```js
import { h, renderToString } from 'lume-ssr';

const Greeting = ({ name }) => h('p', null, 'Hello ', name);
console.log(await renderToString(Greeting, { name: 'A & B' }));
```

Output: `<p>Hello A &amp; B</p>`. Text children are escaped; no browser JavaScript is needed.

## Install and try

The standalone line uses 0.x versions. npm's historical 1.0.0 release is different. Once the maintainer publishes 0.13.2, install it explicitly with `npm install lume-ssr@0.13.2`. Check availability with `npm view lume-ssr@0.13.2 version`. The standalone release channel is `next`, not the historical `latest`.

To try the development checkout before publication, use Node.js 18+:

```sh
git clone --branch evolution/standalone-ssr --single-branch https://github.com/sathvikc/lume-ssr.git
cd lume-ssr
node examples/standalone.mjs
```

To use the renderer in another project, see [local package installation](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/site/content/quickstart.md#install-the-development-package). The same guide shows how to enable typed JSX.

## What you can build

| Example | What it shows |
| --- | --- |
| [Inventory](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/inventory/README.md) | Search, forms and validation without browser scripts. |
| [SQLite list](examples/sqlite-list/README.md) | Server-rendered data with missing-stock fallback. |
| [Ordered report](examples/ordered-report/README.md) | Stream complete table rows as data arrives with `sequenceResponse`, `renderSequence` or a native cursor adapter. |
| [Cart](examples/selective-enhancement/README.md) | Optional client enhancement over a native form. |
| [Static docs](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/static-docs/README.md) | Markdown pages with shared navigation. |

[All examples](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/site/content/examples.md) include Express, Hono, local Workers and inline SVG/MathML. These are runnable local examples, not hosted demos. [See the browser screenshots and how to reproduce them](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/screenshots/README.md).

## Documentation

| Goal | Guide |
| --- | --- |
| Get started | [Quick start](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/site/content/quickstart.md) |
| HTML, JSX, Fetch or streams | [API reference](docs/api-reference.md) |
| Use an existing server | [Runtime portability](docs/portability.md) |
| Add behavior | [Plugins](docs/extending.md), [optional browser code](docs/client-hydration.md) |
| Render user data safely | [Security](SECURITY.md) |

Lume SSR renders HTML; your app owns routing, data, authentication and browser behavior. Root strings are trusted markup. Pass untrusted text as children (or use a Fragment); read the security guide before using raw HTML or interpreted attribute values.

The [documentation site](https://github.com/sathvikc/lume-ssr/tree/evolution/standalone-ssr/site) is built with Lume Docs. Its source and local preview instructions are in the repository. The installed package includes the matching public reference and selected examples.

## Version status

Standalone releases use 0.x versions. See the npm release status before installing; the version in this checkout is not itself proof of publication.

## Contributing

See [CONTRIBUTING.md](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/CONTRIBUTING.md), [design notes](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/design/README.md) and [benchmark methods](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/bench/README.md).

## License

MIT
