# Stream independent pages over Node HTTP/2

Lume SSR returns HTML bytes in a standard Web Stream. Node's HTTP/2 server can send those bytes on separate streams sharing one connection. One request's cancellation must not cancel another request's data or close the entire session.

This local example uses the native `node:http2` stream API and a separate AbortController for each response. Keep application data and CSP nonces request-scoped. The renderer still has no HTTP server dependency.

## Write the response

Read the first chunk before committing a success status. Then write each chunk and wait for Node's drain event when write returns false:

```js
const reader = body.getReader();
let part = await reader.read(); // catch failure before sending the headers
stream.respond({ ':status': 200, 'content-type': 'text/html; charset=utf-8' });
while (!part.done) {
    if (!stream.write(part.value)) await once(stream, 'drain', { signal });
    part = await reader.read();
}
stream.end();
```

The [complete adapter](server.mjs) also handles closing streams, cancels/releases the reader, sends an empty HEAD without starting rendering, and forwards the per-stream abort signal to the renderer and cooperative source. In HTTP/2 do not send HTTP/1 connection-specific headers such as Connection or Transfer-Encoding.

## Failures before and after headers

The tested adapter returned a clean 500 when an ordered source failed before its first chunk. After sending a 200 and some rows, it could not change the status.

One important difference in actual Node24.24.0:

| Late failure handling | Server reset code | Client observation |
| --- | ---: | --- |
| `stream.close(NGHTTP2_INTERNAL_ERROR)` (negative control) | 2 | Code 0, clean end, incomplete HTML |
| `stream.destroy(error)` | 2 | Code 2, ERR_HTTP2_STREAM_ERROR, no clean end |

Both responses were missing the completion footer. This is what the Node client and server APIs reported on this version, not a raw-frame trace or guarantee for other versions. For a fatal post-header body error, the example uses destroy(error) on that individual stream with an observed error event, not on the session. Check critical data before committing headers where failure must produce a specific status. Use a visible completion marker for finite reports; a client can still receive partial HTML despite an error.

## Slow readers and cancellation

One native client opened 13 distinct streams in a single loopback session, using a 16 KiB initial receive window. The large report had 128 rows, about 8 KiB each. While its reader was paused, its producer yielded 16 rows and blocked awaiting drain. Other independent buffered, ordered and nonce-protected progressive responses finished on the same session. After resuming, the large response matched all 1,055,300 expected bytes.

One other stream was canceled with RST_STREAM CANCEL (code 8) while its source was waiting. It received only the header; the cooperative iterator's return, finally and work-abort each happened once. Other responses remained intact. The session served a final request with no GOAWAY or session error.

These numbers are not a buffer limit: the server and client libraries, connection and stream flow-control windows, network and intermediaries can all buffer or constrain traffic. A paused reader is not immediately a stopped producer. The example sets no generic concurrency, memory or latency guarantee.

## Run the verified local fixture

```sh
checkout="$PWD"
demo="$(mktemp -d)"
tarball="$demo/$(npm pack --ignore-scripts --pack-destination "$demo" --silent)"
cp "$checkout"/examples/http2/{server,verify}.mjs "$demo/"
cd "$demo"
npm init -y
npm pkg set type=module
npm install --offline --ignore-scripts "$tarball"
node --unhandled-rejections=strict verify.mjs
```

The test starts and stops a native cleartext HTTP/2 server on loopback only; no external requests or user data. Actual installed 0.5.1 and Node24.24.0 produced [the same evidence](evidence.json) three times. It verifies HEAD, 404/405, status/headers, exact escaped ordered bodies, two distinct progressive nonces and right-before-left completion with exact normalized bytes versus direct rendering, stream-specific failures and cooperative cleanup. The progressive case checks wire markup and CSP headers, not browser script execution. No browser, TLS/ALPN, HTTP/3, proxy or hosted-service behavior is established.

References: [Node24 HTTP/2 stream and session API](https://nodejs.org/download/release/latest-v24.x/docs/api/http2.html), [RFC 9113 flow control](https://www.rfc-editor.org/rfc/rfc9113.html#section-5.2), [stream errors](https://www.rfc-editor.org/rfc/rfc9113.html#section-5.4.2), [HTTP/2 fields](https://www.rfc-editor.org/rfc/rfc9113.html#section-8.2.2).
