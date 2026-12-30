# Compress an ordered report without delaying its shell

An HTML chunk written by your server is not necessarily HTML the browser can decode. A compressor can hold bytes while it waits for more data. A script-free ordered report can flush its compressed shell, then stream rows normally.

This example uses installed Lume SSR's sequenceResponse and only native Node HTTP and zlib APIs for serving. It renders a finite cooperative cursor; no client JavaScript, framework, database or new library API.

## Use the native pipeline

After deciding response status, encoding and headers in your application, convert the Web Stream to a Node readable:

```js
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip, constants } from 'node:zlib';

// html is a sequenceResponse; compression policy belongs to your adapter.
const body = Readable.fromWeb(html.body);
const headers = new Headers(html.headers);
headers.delete('content-length');
headers.set('content-encoding', 'gzip');
headers.append('vary', 'Accept-Encoding');
res.writeHead(html.status, Object.fromEntries(headers));
await pipeline(body, createGzip({ flush: constants.Z_SYNC_FLUSH }), res, {
    signal: requestSignal
});
```

Pass the same request cancellation signal to sequenceResponse and the pipeline, and the sequence's cooperative work signal to the cursor. Abort on an unfinished response's close event. The [complete fixture](server.mjs) shows these steps, identity and unflushed alternatives, HEAD and explicit status preflight.

This fixture has no Set-Cookie headers. Choose the encoding using your application's HTTP negotiation and header policy (preserve existing Vary fields, do not reuse an uncompressed Content-Length, handle q-values and unsupported encodings). The fixture uses explicit local route names and checks only a bare gzip token, not a production Accept-Encoding parser. Avoid blindly compressing sensitive responses containing secrets and reflected input. A successful compression stream is not proof that a cursor or network completed.

## What arrives before the cursor is released?

Three complete local trials on Node24.24.0 with installed Lume SSR0.6.2. A direct HTTP/1.1 client holds the first row. It measures received compressed entity bytes and incremental gunzip output, not HTTP headers or server writes.

| Encoding | Wire bytes before release | Decoded HTML before release | Complete coded body |
| --- | ---: | ---: | ---: |
| Identity | 164 | 164 | 2,064 |
| Default gzip | 10 | 0 | 354 |
| Gzip with sync flush | 133 | 164 | 641 |

The default gzip control still had no decoded bytes after a held 200 ms observation. With sync flush, the entire 164-byte shell arrived before any of the 32 rows. All three complete decoded bodies are byte-identical. For this small, repetitive report, flushing increased gzip bytes by 81% versus default gzip (641/354); it still reduced the identity body by 69%. This is a compression-ratio tradeoff for the fixture, not a universal overhead estimate.

Actual sandboxed Chrome156.0.8078.4 with JavaScript disabled and CSP script-src none showed the heading and empty table before releasing the first row for both identity and flushed gzip. After release, it showed all 32 exact literal row texts and completion note, with no injected image, script or handler nodes. The default gzip negative observation is from the incremental HTTP decoder, not a claim about browser paint timing.

## Slow readers and disconnected clients

A separate 256-row response uses deterministic synthetic poorly compressible text (22,385,548 decoded bytes), and a real HTTP client pauses reading. Demand reached a stable plateau for at least 200 ms, then reading resumed.

| Encoding | Rows generated while paused | Response drain events | Complete coded bytes |
| --- | ---: | ---: | ---: |
| Identity | 47/256 | 256 | 22,385,548 |
| Default gzip | 85–94/256 | 2 | 16,867,758 |
| Gzip with sync flush | 85–94/256 | 2 | 16,873,357 |

All three trials matched the expected decoded digest; compressed pull counts varied between trials. Gzip uses other buffering layers, and the smaller encoded bytes let more rows arrive in those buffers. A pause therefore does not stop the source immediately. These observations are not a fixed pull limit, memory bound, throughput comparison or guarantee under compression of more repetitive content. For real data, bound individual rows/pages and the source's own eager work.

Actual client disconnect while the cursor waited for its first row returned and released the direct cursor once in each mode. The work signal aborted, no row or completion footer was emitted and the adapter did not report success. Identity and flushed gzip late failures preserved the already-committed 200, terminated the body and omitted the completion marker. HEAD follows the same deterministic status and representation decisions as GET, then skips the cursor. In each mode the verifier performs HEAD before GET and checks matching 200 success, 503 preflight and fixture-full responses (including preflight at capacity), identical applicable metadata, zero HEAD task/acquisition and zero body bytes even on an independent raw HTTP/1.1 socket. Successful gzip HEAD includes the gzip content-encoding; the identity 503 error representation does not. A full 128-task fixture stays full; no failed request opens a cursor. Unsupported gzip negotiation returns 406 for GET/HEAD and invalid methods return 405. See [RFC 9110 §9.3.2](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.3.2). A browser can repair incomplete HTML, so a visible table alone does not mean success.

Explicit flushing improves incremental delivery in this direct connection. It does not force a proxy, CDN or browser to release bytes; the [earlier Caddy proxy example](../express-http/proxy.md) deliberately buffers an already flushed origin. Use an end-to-end decoder or real browser against your intended deployment. See [Node24.24.0 zlib flushing](https://nodejs.org/download/release/v24.24.0/docs/api/zlib.html#flushing) and [stream pipeline](https://nodejs.org/download/release/v24.24.0/docs/api/stream.html#streampipelinesource-transforms-destination-callback).

## Run locally

From a checkout, with an empty consumer:

```sh
checkout="$PWD"
demo="$(mktemp -d)"
tarball="$demo/$(npm pack --ignore-scripts --pack-destination "$demo" --silent)"
cp "$checkout"/examples/ordered-compression/{server,verify}.mjs "$demo/"
cd "$demo"
npm init -y
npm pkg set type=module
npm install --ignore-scripts "$tarball"
node server.mjs
```

The printed URL is loopback only; the server returns synthetic data. Stop it before running the standalone verifier, which starts its own server and holds/releases gates programmatically. For actual browser verification install Playwright1.64.1 in the temporary consumer and use official [Chrome for Testing](https://googlechromelabs.github.io/chrome-for-testing/) headless shell156.0.8078.4:

```sh
npm install --ignore-scripts playwright@1.64.1
node --unhandled-rejections=strict verify.mjs /absolute/chrome-headless-shell
```

The [pre-review status receipt](evidence/head-before-review.txt) recorded the original mismatch; columns are case, mode, method, status, encoding, decoded body length and task count. The corrected full receipts include the raw-wire HEAD controls. [Trial 1](evidence/run1.json) · [Trial 2](evidence/run2.json) · [Trial 3](evidence/run3.json). No Brotli, TLS/HTTP2, remote proxy, bandwidth, browser paint or production performance guarantee. Runtime, package, dependencies and version unchanged.
