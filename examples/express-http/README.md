# Serve a report with Express

Keep your Express routes and middleware. Use Lume SSR for typed HTML, either buffered or streamed. This example uses fictional support-ticket counts and the same JSX components for both routes.

From the checkout root, run:

```sh
tarball="$(npm pack --silent)"
cd examples/express-http
npm ci --ignore-scripts
npm install --no-save --package-lock=false --offline --ignore-scripts "../../$tarball"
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

Checked with Node 24.24.0, Express [5.3.0](https://github.com/expressjs/express/releases/tag/v5.3.0), TypeScript 5.9.3 and the locally packed Lume SSR 0.3.4. The example's lockfile is separate; Express is not a renderer dependency. No browser, proxy buffering, hosted server, throughput or assistive-technology claim is made.

References: [Express routing and HEAD](https://expressjs.com/en/5x/api/application/#app.METHOD), [response methods](https://expressjs.com/en/5x/api/response/), [Express error handling](https://expressjs.com/en/5x/guide/error-handling/), [Node response lifecycle](https://nodejs.org/docs/latest-v24.x/api/http.html#event-close_2), [Node streams](https://nodejs.org/api/stream.html#streampipelinesource-transforms-destination-callback).
