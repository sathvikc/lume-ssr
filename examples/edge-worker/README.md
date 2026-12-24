# Run a Fetch handler in a local Worker

This example renders an accessible search form and a report using typed JSX.
The normal route returns resolved HTML under a script-free Content Security
Policy (CSP). The optional `/progressive` route sends a loading message and
then a resolved report with Lume's nonce-protected swap scripts.

`worker.tsx` is the application. It reads the request URL, renders an escaped
query and passes the request signal to both the renderer and its own delayed
work. It has no persistent state, outbound calls, Node built-ins or Lume.js.
The delay is synthetic. `probe.tsx` is only the verification wrapper, not a
route to expose in an application.

## Try it locally

From the repository checkout, pack the unpublished package and copy the
example to a separate npm consumer:

```sh
tarball="$(pwd)/$(npm pack --silent)"
demo=$(mktemp -d)
cp examples/edge-worker/{worker.tsx,probe.tsx,tsconfig.json,verify.mjs} "$demo/"
cd "$demo"
npm init -y
npm pkg set type=module
npm install --save-exact "$tarball" miniflare@5.20261217.1 esbuild@0.28.2 typescript@5.9.3
./node_modules/.bin/tsc
node verify.mjs
```

Miniflare is a local test tool, not a Lume-SSR dependency. Its pinned version
requires Node 22.19 or later for the host test runner. esbuild compiles the
installed TSX and package into a standalone ESM bundle using its browser
platform setting, without Node polyfills. TypeScript checks it separately.
The verifier rejects bundle inputs other than the two example files and
the installed Lume-SSR source, and checks that no external imports remain.

The example was tested with local workerd 2026-12-17 (Miniflare
5.20261217.1) on Linux, with Node 24.24.0 as the host. The compatibility
date is 2026-12-17. Node compatibility is enabled by default for dates
on or after August 4, 2026, so the test explicitly disables both
`nodejs_compat` and `nodejs_compat_v2`. The actual Worker returned
`typeof process` and `typeof Buffer` as `undefined`. Miniflare v5
provides `convertV4MiniflareOptions` for the earlier options API. The
test binds an ephemeral port on loopback, disables CF metadata fetching,
telemetry and the dev registry, rejects outbound fetch calls, and
disposes the emulator afterwards. No Cloudflare account, credentials,
remote bindings, charges or deployment are required.

## What the verifier checks

- A normal GET produces escaped form attributes and text, status 200,
  HTML content type, no-store, the script-free CSP and no loading
  placeholder or generated script. An unknown route returns 404.
- Two concurrent progressive HTTP responses receive their own data and
  nonces. The test reads them concurrently, observes the loading shell
  before the resolved template, and checks that both generated scripts
  have the response's nonce. It does not require a particular number of
  HTTP chunks or measure latency.
- Inside the actual Worker, a controlled pending promise leaves the shell
  available until release; cancellation closes a pending reader and a later
  rejection does not break the next render. Explicit abort rejects a pending
  read with the caller's exact reason; buffered boundary recovery produces
  the intended text.
- The loopback HTTP client deliberately aborts a progressive response.
  Its reader rejects with AbortError and a later request succeeds. The
  server's `request.signal` abort event was **not observed** in local logs
  in this test (a separate log marker verified the logging hook). Client
  cancellation and the in-Worker stream checks do not prove that application
  cleanup runs after a real network disconnect.

The request signal is available inside this Worker. Cloudflare
[documents incoming request cancellation](https://developers.cloudflare.com/workers/configuration/compatibility-flags/#enable-requestsignal-for-incoming-requests)
as enabled by default for compatibility dates on or after November 17,
2026; use `enable_request_signal` on earlier supported dates. Pass the
signal separately to cancellable application work; the renderer does
not cancel arbitrary promises. The local result above is deliberately
limited to what was observed, not a guarantee about hosted Workers.

No browser, live Cloudflare deployment, visual swap, or application
hosting performance was tested. This example also does not add routing,
storage, authentication or a Cloudflare SDK to the renderer. If you
need a status determined by async success or failure, resolve the
document before creating the response rather than relying on errors
after streaming begins.

References: [Cloudflare local development](https://developers.cloudflare.com/workers/local-development/),
[Miniflare](https://developers.cloudflare.com/workers/testing/miniflare/),
[Miniflare API and CF metadata settings](https://developers.cloudflare.com/workers/testing/miniflare/get-started/),
[Node compatibility flags](https://developers.cloudflare.com/workers/configuration/compatibility-flags/#nodejs-compatibility).
