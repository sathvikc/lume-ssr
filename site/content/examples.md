# Examples

Run these examples from the repository checkout. They use fictional data and are not hosted demos.

## See real output

Actual local Chrome capture, 390 × 600, with JavaScript disabled. Open the modal, edit the form and confirm a normal POST. [Run the dialog example](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/dialog-review/README.md) · [See the submitted receipt](screenshots/dialog-review-receipt.png).

![Native confirmation dialog with edited quantity, delivery and request note](screenshots/dialog-review-open.png)

[Sandboxed HTML and SVG report](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/srcdoc-report/README.md) · [See the report preview](screenshots/srcdoc-report.png).

Earlier captures: [Form waiting](screenshots/form-pending.png) · [Form ready](screenshots/form-complete.png) · [Inventory search](screenshots/inventory-search.png) · [Validation](screenshots/inventory-validation.png) · [Rows arriving](screenshots/ordered-report-pending.png) · [Completed report](screenshots/ordered-report-complete.png) · [Lazy cart](screenshots/selective-cart.png) · [SVG and MathML](screenshots/svg-mathml.png).

[All screenshots and reproduction steps](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/screenshots/README.md).

## Inventory without JavaScript

Search the inventory, request a supply, and get an ordinary server-rendered receipt. Try it with Node.js 18+:

```sh
node examples/inventory/server.mjs
```

Open http://127.0.0.1:8000. Search for `coffee`, then request 13 units.

Actual handler results:

| Action | Result |
| --- | --- |
| Search for coffee | 200 · 1 supply found for “coffee” |
| Request 13 units | 422 · Only 12 are available. |
| Request 2 units | 303 · redirects to the receipt |

[Run the inventory example](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/inventory/README.md).

## More examples

### Start with ordinary HTML

| Want to build… | Start here |
| --- | --- |
| HTML without compiling JSX | [Standalone JavaScript](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/standalone.mjs) |
| Script-free independent and exclusive disclosure panels | [Native disclosures](https://github.com/sathvikc/lume-ssr/blob/3ec78e738a7de513db16d60a06932a851726df2d/examples/native-disclosures/README.md) |
| Native typed GET/POST forms, repeated controls and validation | [Native forms](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/native-forms/README.md) |
| A list backed by real SQLite | [SQLite list](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/sqlite-list/README.md) |
| A cart with optional browser behavior | [Selective enhancement](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/selective-enhancement/README.md) |
| A chart, table and equation | [SVG and MathML report](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/foreign-content/README.md) |
| Native Web Components and shadow DOM without JavaScript | [Native shadow DOM](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/shadow-dom/README.md) |
| A static site made from Markdown | [Static docs](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/static-docs/README.md) |
| Reuse SVG symbols from a separate file | [External SVG sprite](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/external-svg-sprite/README.md) |

### Responses, forms and request data

| Want to build… | Start here |
| --- | --- |
| Small multipart form preview, native and optionally enhanced | [Multipart preview](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/multipart-preview/README.md) |
| Preserve separate cookie fields in a plain Node HTTP adapter | [Node cookie bridge](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/node-cookie-bridge/README.md) |
| Public HTML validators and private no-store responses | [Public representation caching](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/public-cache/README.md) |
| A Node HTTP app with buffered, compressed and streamed routes; native form outside swaps | [Express integration](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/express-http/README.md) |
| Tenant-specific asset paths without global plugin mutation | [Per-request composition](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/tenant-composition/README.md) |
| A Node server that accepts the standard Response directly | [Fastify integration](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/fastify-http/README.md) |
| Nonce-authorized progressive regions with Trusted Types enforcement | [Trusted Types](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/trusted-types/README.md) |
| A Fetch router and real Node middleware/streaming | [Hono integration](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/fetch-hono/README.md#use-hono-middleware-and-a-real-node-server) |
| A local edge Worker | [Local Worker](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/edge-worker/README.md) |
| Keep local dates and decimal form values intact | [Machine form values](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/machine-form-values/README.md) |
| Localized text and direction in native forms | [Native locale](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/native-locale/README.md) |

### Streaming large or slow results

| Want to build… | Start here |
| --- | --- |
| Multiple independent streams on one HTTP/2 session | [Native Node HTTP/2](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/http2/README.md) |
| An ordered report on native Bun or Deno | [Native ordered streaming](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/native-sequence/README.md) |
| Concurrent ordered reports with slow and disconnected readers | [Loopback benchmark](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/bench/concurrent/README.md) |
| Overlap a few detail loads while keeping rows in order | [Bounded preparation window](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/ordered-window/README.md) |
| A large report streamed row by row | [Ordered report](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/ordered-report/README.md) |
| Keep an ordered report incremental through gzip | [Native ordered compression](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/ordered-compression/README.md) |
| Actual proxy buffering, gzip delivery and incremental forwarding | [Caddy reverse proxy](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/express-http/proxy.md) |
| A streamed report with an independent optional note | [Independent summary](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/independent-summary/README.md) |
| Explore streaming under a policy which prohibits inline scripts (research only) | [External CSP experiment](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/external-csp/README.md) |
The actual SVG report also renders a table, with “Open & ready” at 8 and “Closed <review>” at 5. See the example for its full page output and verification. Reusing inline SVG charts? [Avoid ID collisions](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/foreign-content/README.md#reuse-svg-components-without-id-collisions).

## Add optional interactivity

Start with ordinary HTML. The cart example compares fetching HTML, creating DOM from JSON and reusing a JSX component. [Browser behavior](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/client-hydration.md) explains the choices.

## Runtime evidence

For exact supported versions and local Worker observations, see [runtime portability](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/portability.md#local-workers). These are local tests, not claims about hosted edge deployments or browser behavior.
