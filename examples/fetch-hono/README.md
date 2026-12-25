# Serve pages and fragments with Hono

This example uses Hono 5.0.5 to route Fetch requests and the installed Lume-SSR package to render HTML. Hono 5 requires Node 22.12 or newer; the renderer itself still supports Node 18. The example is not a runtime dependency.

From the repository root, run:

```sh
tarball="$(npm pack --silent)"
cd examples/fetch-hono
npm ci --ignore-scripts
npm install --no-save --package-lock=false --offline --ignore-scripts "../../$tarball"
node verify.mjs
```

The test exercises the real Hono Fetch dispatch. For GET the page is rendered with a script-free policy and composes shared head tags with async page metadata. An HTML fragment uses the same component. A HEAD request is answered before dispatch for the two routes with known representation headers. It does not invoke the component. No content-length is supplied because the app does not know it without rendering. An empty GET returns a native 204 response. Use a native null-body response whenever your application or cache middleware decides on 204, 205 or 304.

The sample is intentionally no-store. Do not copy a cache rule to personalized pages; representation selection, validators, authentication and conditional GET/HEAD semantics belong to the server. See [HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.3.2), [Fetch](https://fetch.spec.whatwg.org/#null-body-status) and [Hono routing](https://hono.dev/docs/guides/best-practices). HEAD handling can otherwise invoke a GET handler before dropping its body.

A 0.2.0 regression was reproduced on Node 24: invalid status 204, 304, 99 or malformed status text each invoked the component once before Response construction failed. In 0.2.1 validation occurs first. No new helper or server-specific dependency is required in core.

## Use Hono middleware and a real Node server

If middleware prepares headers with `c.header()` or `setCookie()` before the handler, use Hono's response builder to adopt the renderer's live body. Returning a separately created Response directly can lose prepared headers in Hono 5.0.5. A prior `c.status()` also does not set the status of that separate Response.

For a buffered page, await it before returning the response:

```tsx
return c.html(await renderToString(Page, props), 200, headers);
```

For streaming, pass the live stream to `c.body()`; do not call `text()` just to transfer it:

```tsx
const status = 200;
const response = htmlResponse(Page, {
    props, status, signal: c.req.raw.signal, nonce, headers
});
if (!response.body) throw Error('Expected HTML response body');
return c.body(response.body, { status, headers: response.headers });
```

The [typed HTTP example](http.tsx) demonstrates both, with an independent [Hono JSX file](hono-widget.tsx) using `@jsxImportSource hono/jsx`. Lume JSX uses `@jsxImportSource lume-ssr`. Do not pass Hono's JSX objects to Lume as though they were Lume-rendered elements.

From the installed example directory above, using Node 22.12 or newer:

```sh
npm run build
npm start
```

Open http://127.0.0.1:8000/progressive, or use `/buffered` and `/resolved` for script-free HTML. These use fictional data and demonstration cookies. Nothing is stored or sent outside the local server.

### Status, errors and disconnects

Hono maps HEAD to GET before matching routes, so this example checks the raw request method in middleware for the known HTML routes and returns a null body without starting render work. Both the before and after middleware still run. It deliberately omits content length rather than rendering just to calculate it.

| Case | Observed behavior |
| --- | --- |
| Buffered render throws before a response is returned | Hono's `onError` returns a clean 500 |
| A progressive shell fails before its first bytes | Direct Fetch response status is already 202; reading its body rejects. Node adapter 2.2.0 returned 500 “Internal Server Error”, not the Hono error handler |
| A late section fails | A local Suspense recovery can render an error message |
| A late recovery throws after the shell | The body read rejects; already sent status cannot change |
| Client aborts after the shell | Both cooperative loads observe request cancellation on the tested adapter |

Validate critical status decisions before returning a stream. Pass the request signal to application data work as well as the renderer; aborting a stream does not by itself cancel arbitrary promises. The example uses `serve({ fetch: app.fetch, overrideGlobalObjects: false })` from @hono/node-server 2.2.0. The adapter behavior is specific to that tested configuration.

### Compression

The built-in Hono `compress()` middleware on `/compressed` piped the HTML through a gzip stream. In three local trials with both data promises deliberately held, the HTTP client received 10 gzip bytes but zero decoded HTML bytes after another 200 ms; the uncompressed route delivered the shell while data was still held, even when the client accepted gzip.

When both promises resolved, the compressed bodies were 523–524 bytes and decoded to 1,088 bytes; markup matched the identity response except the fresh nonce. These observations are not universal timings or server throughput. Exclude latency-sensitive progressive routes from compression if your actual transport buffers them; test the entire path with the client's decoder before assuming that origin writes are visible. Proxy, codec, socket buffering and slow-reader memory behavior are separate from the renderer.

```sh
npm run verify:http
npm run verify:browser -- /absolute/path/chrome-headless-shell
```

The [HTTP receipts](http-evidence.json) cover three rounds of direct Fetch and real local Node HTTP. The [browser receipt](browser-evidence.json) uses sandboxed Chrome for Testing 156.0.8078.4 with Playwright 1.64.1. It verifies actual out-of-order DOM updates under a nonce CSP, two distinct cookies (one HttpOnly), escaped text, script-free resolved HTML with page JavaScript disabled, and a separate Hono JSX route. Use the [verified official Chrome setup](https://github.com/sathvikc/lume-docs/tree/4f3298e9fe507486d8da382b5fa39c81ab1e68fb/examples/external-docs/rtl-versions).

No new renderer dependency or adapter is required. This is local evidence, not a production deployment, security or cross-browser guarantee.

References: [Hono Node adapter](https://hono.dev/docs/getting-started/nodejs), [context responses](https://hono.dev/docs/api/context), [middleware ordering](https://hono.dev/docs/guides/middleware), [streaming error behavior](https://hono.dev/docs/helpers/streaming).
