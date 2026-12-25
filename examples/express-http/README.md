# Serve a report with Express

[See actual browser screenshots](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/screenshots/README.md#native-form).

Keep your Express routes and middleware. Use Lume SSR for typed HTML, either buffered or streamed. This example uses fictional support-ticket counts and the same JSX components for both routes.

From the checkout root, run:

```sh
tarball="$(npm pack --silent)"
cd examples/express-http
npm ci --ignore-scripts
npm install --no-save --offline --ignore-scripts "../../$tarball"
npm run build
npm start
```

Open [the buffered report](http://127.0.0.1:8000/buffered) or [the progressive report](http://127.0.0.1:8000/report). Try adding `?queue=Billing` to either URL. These are local routes, not deployed demos.

Both end up displaying this data:

```text
Support queue
• Open & ready: 8
• Waiting <review>: 5
```

The progressive response first sends a loading message and later a replacement with the counts. The buffered page waits for the same data and uses no scripts.

## Choose when to send

Express supplies the HTTP response, not a built-in JSX renderer. The buffered route uses ordinary `res.send(await renderToString(Page, props))`. The progressive route uses `renderToStream(Page, props, { signal, nonce })` and reads the first chunk before committing headers. Keep the page as a function so Suspense can register its boundaries.

Run `npm run verify` in another terminal without starting the demo. It starts an Express server on an ephemeral loopback port, exercises real HTTP requests and closes it. These are the actual verified outcomes:

| Request or event | Observed result |
| --- | --- |
| Buffered GET | 200; exact escaped HTML, content length, no scripts |
| Concurrent progressive GETs | 200; both shells arrive before data, fresh matching CSP nonces |
| Metadata failure before shell | 500; generic message, pending data canceled |
| Recoverable boundary failure | 200; safe replacement, no internal details |
| Recovery throws after shell | 200 headers already received; client body read fails |
| Client cancels after shell | Server signal aborts, cooperative data wait cancels |
| HEAD, invalid query, empty and missing | No render on HEAD; 400, 204 and 404 respectively |

The verification also sends a 256 KiB replacement intact and checks that the next request succeeds after a failure. A control using Node's native `pipeline(Readable.fromWeb(stream), res)` on the same installed renderer confirmed that a pre-shell rejection destroys the unsent response; Express could not send a 500 on that socket. The example-owned reader avoids that particular failure without a core adapter or dependency.

## What remains the application's job

- The response's `close` event drives a request-local abort controller. Pass that signal to the renderer and to cancellable data work. Arbitrary promises do not stop automatically.
- The reader waits for `drain` when `res.write()` returns false. This does not make a large component or its generated HTML a bounded-memory data stream.
- Explicit HEAD handlers precede GET routes and avoid unnecessary data work. A late failure cannot change the HTTP status; the custom error handler delegates to Express after headers are sent.
- The example uses no-store, a script-free buffered route, and fresh server-side nonces for progressive swaps. Its progressive CSP also permits the renderer's inline fallback style. The buffered route is the choice when scripts or inline styles are not allowed.

Checked with Node 24.24.0, Express [5.3.0](https://github.com/expressjs/express/releases/tag/v5.3.0), TypeScript 5.9.3 and the locally packed Lume SSR 0.3.4. The example's lockfile is separate; Express is not a renderer dependency. The direct HTTP tests do not establish browser rendering, proxy buffering, hosted-server throughput or accessibility.

References: [Express routing and HEAD](https://expressjs.com/en/5x/api/application/#app.METHOD), [response methods](https://expressjs.com/en/5x/api/response/), [Express error handling](https://expressjs.com/en/5x/guide/error-handling/), [Node response lifecycle](https://nodejs.org/docs/latest-v24.x/api/http.html#event-close_2), [Node streams](https://nodejs.org/api/stream.html#streampipelinesource-transforms-destination-callback).


## Streaming behind compression

An early HTML chunk is not necessarily an early decoded chunk. Try the same progressive route with Express's [compression middleware](https://expressjs.com/en/resources/middleware/compression/):

```sh
npm start -- default  # middleware buffers compressed output
# alternatively: npm start -- flush
curl --compressed --no-buffer http://127.0.0.1:8000/report
```

Stop the first server before starting the alternative. The default example mode without arguments still has compression off. In flush mode the reader calls `res.flush()` after each write; it still waits for `drain` if the write reports backpressure.

Run `npm run verify:compression` to test the actual HTTP bytes. The test holds the data promise open until the decoded shell is observed (or waits 200 ms in the unflushed control).

| Mode | Shell before data? | Example body bytes |
| --- | --- | ---: |
| No compression | Yes | 896 |
| Gzip, default | No | 562–565 |
| Gzip, explicit flush | Yes | 643–647 |
| Identity negotiated with middleware | Yes | 896 |

Four local runs with Node 24.24.0, Express 5.3.0, compression 1.8.2 and installed Lume SSR 0.3.6. Byte counts exclude HTTP framing and vary with fresh nonces. Each decoded document matched except for its nonce. The flushed route also passed a paused-reader 256 KiB replacement, safe recovery, fatal late body failure, disconnect cancellation, a pre-shell 500 and bodyless HEAD. These are not browser paint or throughput measurements.

If streaming still appears buffered, compare the public endpoint with the origin using a client that incrementally decodes the body. Codec flushing trades some compression efficiency for earlier output; it cannot force a proxy, CDN or browser to release or paint bytes. For example, [NGINX proxy buffering](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_buffering) is a separate setting; disable it only where needed and verify the end-to-end route. To opt out of this middleware for a sensitive response, its documentation specifies `Cache-Control: no-transform`; that is separate from `no-store`. No reverse proxy, CDN, browser, Brotli or HTTP/2 was part of that direct test. See the separate [real reverse-proxy guide](proxy.md) for Caddy buffering and RFC 10036.


## Keep editable controls outside a pending swap

Open [the local request preview](http://127.0.0.1:8000/form). Its editable form is sent immediately; the availability message has a separate Suspense boundary. The submit button uses a normal POST and returns a script-free preview without storing anything. The same form supports a multiline note, multiple selected topics and a checkbox; only the message is replaced.

Use textarea children and option selected rather than React-style value or defaultValue on these controls. If the choices themselves arrive asynchronously, put Suspense around the **whole** control with a non-editable fallback, or use [the buffered version](http://127.0.0.1:8000/form?buffered=1). Never put a pending swap inside select or textarea.

```sh
npm run verify:form
```

This checks actual local HTTP with strict TSX and parse5 8.0.0. It holds the availability promise open, parses the shell, submits edited multiline text and repeated topic values, checks a matching CSP nonce and confirms the later replacement contains no form controls. The buffered view has no generated scripts; invalid or duplicate choices return 400, and an oversized form returns 413. This is parsed markup and direct HTTP submission, not a browser interaction or focus-preservation test. Use fictional values only; there is no persistent state or production authentication.


## Skip cancelled lazy work

Some query builders return a lazy thenable, which starts a query only when consumed. If a root component aborts synchronously or a registered recovery aborts before returning that result, the renderer should not start the unused query.

```sh
npm run verify:abort-work
```

The verifier uses Node's in-memory SQLite database (Node 22.13+; checked on 24.24.0) and actual loopback HTTP. On 0.3.7 it recorded two unwanted SQL reads; on 0.3.8 it recorded none in those two aborted cases. Ordinary lazy reads and successful recovery still work. A pre-shell cancellation returns 503 in this fixture; an already-200 late failure terminates the body. The fixture also verifies actual client disconnect and a healthy follow-up. This does not cancel an SQL statement already running, and it is not a Prisma integration. References: [AbortSignal](https://dom.spec.whatwg.org/#interface-abortsignal), [lazy Prisma queries](https://www.prisma.io/docs/orm/v7/reference/prisma-client-reference), [Node SQLite](https://nodejs.org/download/docs/latest-v24.x/api/sqlite.html).
