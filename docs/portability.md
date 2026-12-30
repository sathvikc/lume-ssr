# Runtime portability

Lume-SSR returns HTML strings, web streams of bytes or Fetch responses. The package does not import Node APIs or depend on a server adapter. Use `h()` in plain JavaScript, or enable JSX in your compiler.

## Native Fetch servers

The same request handler works with both servers:

```js
import { h, htmlResponse } from 'lume-ssr';

const Page = ({ path }) => h('p', null, path);
const fetchPage = req => htmlResponse(Page, {
    props: { path: new URL(req.url).pathname },
    signal: req.signal
});
```

Choose the server startup for your runtime:

```js
// Bun
Bun.serve({ port: 8000, fetch: fetchPage });
```

```js
// Deno
Deno.serve({ port: 8000 }, fetchPage);
```

Forward the request signal as above to stop rendering after a disconnect. Pass the same signal to your own cancellable application work; the renderer does not cancel arbitrary promises.

Deno 2.9 has [legacy request abort behavior](https://docs.deno.com/runtime/reference/deno_serve_legacy_abort/): the default also aborted the request signal after successful responses in our Deno 2.9.10 tests. For a disconnect-specific signal, use the documented `--unstable-no-legacy-abort` option on supported versions: with this option, successful responses left the signal un-aborted and deliberate disconnects aborted it.

Deno documents `info.completed` for completion tracking, but in our local test it resolved both after a successful response and after a deliberately disconnected incomplete response. Do not treat its resolution alone as proof that the client received the entire body.

See [Bun's HTTP server reference](https://bun.com/docs/runtime/http/server) and [Deno's HTTP server guide](https://docs.deno.com/runtime/fundamentals/http_server/) for the server lifecycle and permissions. No server process or deployment is required just to render an HTML string.

## Try a local package

Run `npm pack` from the checkout, then install the generated tarball in a separate consumer with npm. Bun can execute that installed ESM directly. Use `deno run --node-modules-dir=manual` to consume the installed package in Deno. That lets Deno use the same installed package; see its [local package guidance](https://docs.deno.com/examples/local_unpublished_packages_tutorial/). For a local server, Deno also needs permission to listen on the selected host and port.

For TSX, set `jsx: "react-jsx"` and `jsxImportSource: "lume-ssr"` in `tsconfig.json` (Bun) or `deno.json` compiler options. The development `react-jsxdev` runtime is included too. Bun transpiles TSX; use TypeScript separately for strict checking. Deno provides `deno check`. See the [Bun JSX guide](https://bun.com/docs/runtime/jsx) and [Deno JSX reference](https://docs.deno.com/runtime/reference/jsx/).

## Reproduce the checks

The 0.13.2 package was tested on Linux x64 with Node 18.20.8, 20.20.2, 22.24.0 and 24.24.0, Bun 1.5.0 and Deno 2.9.10. The Bun and Deno checks use an installed copy of the same package, including all six public export paths, and a real loopback HTTP server. Deno also checks the fixtures with its TypeScript 6.0.3 compiler. This is version-specific evidence, not a claim that every runtime, edge host, older version or network adapter has been tested.

From the checkout with Node, npm, Bun and Deno installed:

```sh
node scripts/check-package.mjs /path/to/tsc
node scripts/check-portability.mjs /path/to/bun /path/to/deno
```

Use `-` instead of an executable to skip that runtime. To also run the HTTP fixture with Deno's newer request-abort behavior on supported releases, append `--deno-no-legacy-abort` after the two runtime paths. The script packs the local checkout and installs only lume-ssr offline in a temporary consumer. It checks escaped inventory output, all six export paths, production, development and classic JSX, direct TypeScript calls and controlled stream cases. Deno also checks the types of the fixtures.

The HTTP fixture binds an ephemeral port on loopback only and shuts down afterwards. It exercises status, headers, buffered recovery, progressive shells before promise settlement, concurrent request isolation, nonces, a controlled disconnect and late failed application work.

Direct cases check response metadata (invalid statuses and reason phrases, coercion and separate cookies), nested document slots, demand, abort reason identity and silent reader cancellation independently of HTTP buffering. On Deno 2.9.10, the intentional disconnect can print a host AbortError even when all assertions pass.

The existing browser fixture checks the actual progressive DOM behavior. The native-runtime HTTP test checks bytes and server lifecycle, not DOM swaps or CSP execution in new browsers.

## Local Workers

A separate [edge Worker example](https://github.com/sathvikc/lume-ssr/blob/main/examples/edge-worker/README.md) tests the installed 0.13.2 package in local workerd 2026-12-17 via Miniflare 5.20261217.1. Its bundled typed handler runs with both Node compatibility flags disabled. It checks script-free responses, concurrent progressive responses and controlled stream abort and cancellation inside the Worker. A loopback HTTP client also canceled a response, but the server-side request abort event was not observed in the local logs. That is not evidence of server-side cleanup after a disconnect. The example links the runtime's documented request signal behavior and shows how to pass it separately to application work.

The example uses only loopback, no remote bindings or Cloudflare account. The native Bun/Deno check above does not run this example. Neither check establishes managed edge deployment, browser execution, or a hosted service performance result.
