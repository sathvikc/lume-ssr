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
