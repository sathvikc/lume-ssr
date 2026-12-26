# Stream an ordered report without client scripts

[See actual browser screenshots](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/screenshots/README.md#ordered-report).

Use this when rows arrive from a finite asynchronous cursor and the browser can receive a table row at a time. The renderer still does one job: each complete row is rendered as escaped HTML. A native Web Stream controls when the app asks its cursor for the next row.

## Try it

Start with the JavaScript project in the package [README](../../README.md#install-and-try). The installed package contains the example. Copy and run it:

~~~sh
cp -R node_modules/lume-ssr/examples/ordered-report ./report-demo
node report-demo/server.mjs
~~~

Open the printed loopback URL. This is fictional inventory, no database, accounts, JavaScript, bundler or lume-js. The sample waits briefly before each row. The browser can show the table header while rows arrive.

- The default ordered route sends a header and one complete row at a time.
- The buffered comparison is at /?mode=buffered.
- Try /?count=4&delay=400 for slower rows.
- Try /?count=4&delay=400&failAt=2 to simulate a cursor error after the first streamed row. A truncated report does not contain the completion note.
- Try /?before=1 to simulate a preflight failure before generating the report.

The loopback adapter supplies explicit Content Security Policy with no client scripts and no-store. It bounds fixture parameters and records only the most recent 100 local runs. It does not implement real authorization, a database query interface, or a production server.

## When to use this approach

| Case | Choice |
|---|---|
| Small result or status must reflect whether every row succeeds | Buffer with renderToString and return the complete document. |
| Finite cursor, ordered rows, early script-free HTML | Use sequenceResponse or renderSequence with lazy opening, row and closing callbacks, or this explicit pull-controlled recipe. |
| Independent slow regions that must resolve out of order | Use progressive Suspense with its documented client swap-script/CSP and markup-placement constraints. |

renderToStream with progressive:false buffers the entire tree and emits it as a single chunk. It does not automatically make an async iterator into ordered streaming markup. This example deliberately keeps cursor policy outside the JSX renderer. For new reports, [sequenceResponse](../../docs/api-streams.md#sequenceresponseopen-init) composes a native Fetch response directly from a data cursor. The original low-level example remains useful when integrating custom transport policy.

```js
import { raw, sequenceResponse } from 'lume-ssr';
import { Row, shell, tail } from './report.mjs';

function report(openRows, signal, headers) {
    return sequenceResponse(openRows, {
        before: () => raw(shell),
        render: Row,
        after: () => raw(tail),
        signal, headers
    });
}
```

Use `renderSequence(openRows, options)` with the same rendering callbacks for a bare Web Stream. The fixture's cursor factory returns an async generator; a direct custom cursor also works without an intermediate generator. The helper owns cursor return on failure and cancellation, not database-specific cleanup or the HTTP transport.

The shell, closing markup and element names are fixed local code. Row values go through h() and renderToString, not raw string interpolation. The shell opens a real table with caption, column headers and tbody; each chunk is a whole tr with a scoped row header and escaped text. The completion marker is outside the table and only emitted after normal iterator completion. It means generation completed, not that a proxy or the browser confirmed all bytes. HTML parsers may repair a truncated DOM; do not interpret a repaired table alone as proof of success.

## Flow and cancellation

orderedReport(openRows, {signal}) returns a standard ReadableStream. The application supplies a synchronous factory returning an AsyncIterable and passes the provided internal AbortSignal to its database/client where supported. The synthetic cursor implements a cancellable timer and finally cleanup; a real cursor must release its resource on error, return and normal exhaustion. If a factory cannot return an iterator (it throws during acquisition), its own acquisition logic must release any resources it took. The consumer may use new Response(stream) or the Node adapter shown here.

A high water mark of zero means the source does not open the cursor until a row is requested. The stream sends the opening markup on the first read; each subsequent pull awaits at most one next() and emits one complete row or the tail. Reader cancellation calls return() once on the acquired iterator and aborts the application-owned internal signal. If cancellation happens during the synchronous factory, its cleanup promise still waits for the acquired iterator to be returned; it does not pull a row. An external abort errors the reader immediately and initiates cleanup. A rejected return() propagates through explicit reader cancellation; failures during background abort/error cleanup must be handled by the app.

This does not stop other work automatically. If a generator ignores its signal or has a never-settling next(), its queued return() may not complete. The reader can stop receiving chunks but cursor release is not guaranteed until the application cooperates. The example's explicit cancel promise waits for cursor return; the external abort path does not delay reporting the reader error. The buffered comparison also checks for abort after acquisition and explicitly returns an unfinished cursor on failure (including a custom next() rejection). It preserves the primary error if cleanup rejects; its error response waits for cooperative cleanup. Use appropriate timeouts, bounded cursor pages and driver cancellation for real data sources. Never wrap an eager unbounded collection producer and assume the renderer made it pull-driven.

Waiting for a reader does not guarantee one row per network packet. Node adapters, HTTP compression, CDNs, browser networking and parsing can prefetch or buffer. Verify early delivery and actual resource cleanup in the intended deployment rather than infer them from a Web Stream unit test.

Before responding, validate inputs, permission and any setup whose failure must choose the HTTP status. If a buffered render fails before headers, the server can still return an error status. If a streamed response has already committed and a later row fails, the example errors the stream; the HTTP adapter may destroy the connection and the footer is absent. Do not send a new status or fabricate a successful footer after a failure.

Primary references: [WHATWG Streams](https://streams.spec.whatwg.org/), [HTML table content](https://html.spec.whatwg.org/multipage/tables.html), [HTML parser insertion modes](https://html.spec.whatwg.org/multipage/parsing.html), [Node pipeline](https://nodejs.org/api/stream.html#streampipelinesource-transforms-destination-callback).
