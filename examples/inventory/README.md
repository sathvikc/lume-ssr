# Inventory app without browser JavaScript

Search fictional workshop stock and submit a request using native HTML links and forms. No client JavaScript, JSX compiler or Lume.js.

## Run the demo

With Node 18+:

```sh
node examples/inventory/server.mjs
```

If you installed the package in your project, the same demo is bundled:

```sh
node node_modules/lume-ssr/examples/inventory/server.mjs
```

Open http://127.0.0.1:8000 and search for `coffee`. Request Tea & coffee and submit 13 units to see the server reject the request with a field-specific message. Change it to 2 and submit again. The app responds with a 303 redirect to a receipt; reloading it does not repeat the submission. Turn JavaScript off and repeat the same flow.

The actual Fetch handler returns:

| Action | Status | Result |
| --- | --- | --- |
| Search for coffee | 200 | 1 supply found for “coffee” |
| Request 13 units | 422 | Only 12 are available. |
| Request 2 units | 303 | Redirect to /receipt/1 on a fresh run |

For screenshots, open the running example in a browser. Capture the search results and invalid form after following the steps above; the output is a native HTML page. With Playwright installed separately and a local Chromium browser available, the initial search page can also be captured from another terminal:

```sh
npx playwright screenshot --viewport-size="1080,760" 'http://127.0.0.1:8000/?q=coffee' inventory-search.png
```

This is a **local demo with fictional data**, not a deployable stock system. It never reserves inventory or contacts another service. Requests live in an in-memory map until restart. It has no authentication, CSRF protection, durable storage, real stock updates or production request-body limits. Do not deploy it as-is or submit personal information. The small form-size check demonstrates an HTTP error response, not an ingress resource limit.

## Try the actual packaged renderer

From the repository root, use a clean directory and the local package, not the registry's historical latest version:

```sh
demo=$(mktemp -d)
npm pack --pack-destination "$demo"
cp examples/inventory/app.mjs examples/inventory/server.mjs "$demo"
cd "$demo"
printf '{"private":true,"type":"module"}\n' > package.json
npm install --offline --ignore-scripts --no-audit --no-fund ./lume-ssr-*.tgz
node server.mjs
```

Only lume-ssr is installed in that consumer. `app.mjs` exports a `createInventoryHandler()` that accepts a Fetch `Request` and returns a `Response`. It has no Node imports. `server.mjs` is a small Node HTTP adapter that listens only on loopback. Bun or Deno can instead host the same handler using their native server APIs, as described in [Runtime portability](../../docs/portability.md).

## How the app works

- The application owns routing, validation and state. It decides the HTTP status before rendering and returns a fully buffered HTML document.
- Render the same components for initial and invalid form states. User text belongs in element children or explicitly chosen attribute values, not trusted HTML slots; no `raw()` or dynamic user-selected attribute names.
- A rejected request returns 422 and preserves the form values where the controls accept them. The error summary links to the field; field errors have `aria-invalid` and `aria-describedby`. An accepted request returns 303 to a GET page with a receipt, never a second POST on refresh. HEAD returns the same status and headers as GET without a body. Unsupported Fetch-compatible methods receive 405 and an Allow header on known routes. The Node adapter declines TRACE and CONNECT with 501 instead of passing unsupported methods to Fetch; Node's parser may reject TRACK first.
- CSS is a local resource; the demo serves `script-src 'none'`. No swap script or hydration state is needed for this workflow. Use progressive mode only for an application that benefits from it and can support scripts.

## Reproduce verification

From the [source checkout](https://github.com/sathvikc/lume-ssr/tree/evolution/standalone-ssr), the runner packs and offline-installs the renderer in a temporary consumer, then runs HTTP handler assertions and optionally actual loopback browser tests. These tests exercise real native search and POST forms with both JavaScript off and on, keyboard skip and error links, 320px/1024px layout, escaped text, native history and refresh. Direct and raw loopback HTTP assertions also pin HEAD and forbidden-method handling. Supply Playwright Core externally; it isn't a package dependency:

```sh
node scripts/check-inventory.mjs /path/to/playwright-core/index.mjs /path/to/chromium
node scripts/check-inventory.mjs /path/to/playwright-core/index.mjs firefox
# Handler assertions on Node, Bun and Deno, without a browser:
node scripts/check-inventory.mjs - - /path/to/bun /path/to/deno
```

For Firefox, install its Playwright browser separately. The optional Bun and Deno arguments run the same direct Fetch handler assertions; the browser test uses the actual Node HTTP adapter. These checks do not replace a full assistive-technology or production security audit.
