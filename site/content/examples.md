# Examples

These examples run from the repository checkout. Backend examples are not hosted demos. Follow their own setup instructions for runtime versions and optional local tools.

| Example | What it shows |
| --- | --- |
| [Standalone JavaScript](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/standalone.mjs) | Elements, async components and HTML strings without a compiler |
| [Inventory](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/inventory/README.md) | Native links, a form, validation errors and a redirect without browser JavaScript |
| [SQLite list](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/sqlite-list/README.md) | A local database list, independent fallback and cooperative cancellation |
| [Ordered report](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/ordered-report/README.md) | Large HTML tables streamed as complete rows |
| [Selective enhancement](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/selective-enhancement/README.md) | Optional cart previews with a working native form |
| [Hono integration](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/fetch-hono/README.md) | Fetch integration, HEAD requests and null-body statuses |
| [Local Worker](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/edge-worker/README.md) | Typed Fetch handler in workerd with Node compatibility disabled |
| [SVG and MathML report](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/foreign-content/README.md) | Inline chart, data table and equation without a browser runtime |
| [Static docs example](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/static-docs/README.md) | Three Markdown pages rendered to static HTML |

## Add optional interactivity

Start with ordinary HTML. The cart example compares fetching HTML, constructing DOM from JSON and reusing a JSX component. Lume SSR does not require any of those browser approaches. If you already have a client library, keep it independent of your server renderer.

See [browser behavior](docs/client-hydration.md) for ordinary JavaScript and optional client-library integrations.

## Runtime evidence

The local Worker example was run in workerd with both Node compatibility flags disabled; it verified the response and controlled stream operations. A local client canceled its HTTP reader, but the server-side request abort event was not observed. That is not a hosted edge, browser, or server-side disconnect cleanup guarantee. See [runtime portability](docs/portability.md#local-workers) for details.
