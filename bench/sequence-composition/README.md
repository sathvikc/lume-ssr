# Ordered report composition

**Decision:** Add lazy opening, row and closing callbacks to renderSequence, plus sequenceResponse for Fetch handlers. The new helper is worthwhile because a typed data cursor can pass straight through instead of needing a custom iterator adapter. A native Response wrapper alone would not be worth another API.

The [fixed protocol](PROTOCOL.md) compares actual installed Lume SSR 0.5.2, candidate 0.6.0, Node's native ReadableStream.from + TextEncoderStream, and JSX Async Runtime (JAR) 4.0.1. All use one cursor fixture, one HTTP adapter, the same table representation and literal text containing HTML-shaped input.

[Application adapters](adapters.mjs), excluding shared source, view, markup and transport:

| Route | Nonblank source lines | When unread | After reading shell and pausing |
| --- | ---: | --- | --- |
| Lume 0.5.2 direct cursor wrapper | 29 | 0 opens / 0 next | 0 / 0 |
| Lume 0.6.0 composition | 8 | 0 / 0 | 0 / 0 |
| Native generator and encoder | 25 (including shared 15-line generator) | 0 / 0 | 1 / 1 |
| JAR + encoder | 21 (including shared 15-line generator) | 1 / 4 | 1 / 4 |

These line counts include function/braces and reflect this concrete authoring example, not universal code savings. Native and JAR examples explicitly return an unfinished cursor on next failure; a generator's return can still queue behind an outstanding next. In a separate held-next control, the old generator wrapper could not finish reader cancellation until the held next settled (zero returns before release). The new direct path called the cursor's return once and completed reader cancellation while next remained pending. A producer must still implement useful cleanup; no library can make arbitrary ignored work stop. The equivalent old direct wrapper retains the same ownership without that generator limitation.

[JAR's 4.0.1 source/documentation](https://github.com/jeasx/jsx-async-runtime) explicitly describes rendering ahead of slow readers. Native behavior here includes the encoder's buffering; it is not a claim about every native stream configuration. Native ReadableStream.from is not available on Node18. Both alternative routes render ordered HTML without client scripts and have valid uses. Lume requires explicit trusted opening/closing markup because it does not build a document AST or HTML parser.

## Actual results

[Recorded receipt](evidence.json), Node24.24.0, installed packages, loopback real HTTP and sandboxed Chrome for Testing 156.0.8078.4/Playwright 1.64.1. All 12 complete bodies are byte-identical to a separately assembled escaped reference (0, 1 and 3 rows: 238, 306 and 364 bytes). The fourth next call on the three-row report is normal exhaustion. All four HTTP late failure routes send status 202, then truncate without the completion footer (232 bytes in the recorded run); the acquired cursor is returned once. The failure is deliberately held until the client receives the shell, not inferred from server writes. The composed route reports preflight 503, shell failure 500, empty HEAD without creating a producer, and a real client disconnect while the first row is held: one open, next, return, release and work abort. In actual browser with JavaScript disabled and strict CSP, the table heading was visible with no rows and no completion marker while the first row was held. Releasing it showed three correct literal row texts and the completion note, with no script, image or handler nodes.

Existing packed ordered report (including 50,000 rows) and native HTTP/2 regression receipts reproduce byte-for-byte, as do the six public subpath and TSX package checks. The candidate archive SHA256 is `2b166b86d4ea878e7e55362fb0201b5dc2916bc377de601aa5555d89fafdd750`; only one internal module path was added, with no new runtime dependencies. All 201 core tests pass under strict unhandled rejection handling on Node18.20.8 and24.24.0.

Earlier APIs remain available. The existing bare renderSequence form yields escaped fragments on demand; no route, framework dependency, HTML parser, implied HEAD handling or automatic HTTP error recovery was introduced. The Response wrapper uses the same validated metadata behavior as htmlResponse. All headers, preflight, status/error decisions and transport disconnects remain app-owned. This is a functional/DX comparison, not a throughput benchmark or security certification.

## Reproduce

Pack branch commit f00e440d2faf9623b2fa428eca2f1175445d71d4 and the candidate separately and install each tarball into separate empty projects. The baseline archive SHA256 is `bdc30c7b10bef4fe5319c5ddc5d64918a6d6dcaaff7f6be0a26ba31e122a90c4`. In a third tools directory install `jsx-async-runtime@4.0.1 playwright@1.64.1` and [official Chrome for Testing](https://googlechromelabs.github.io/chrome-for-testing/) headless shell 156.0.8078.4. From the candidate checkout:

```sh
node --unhandled-rejections=strict bench/sequence-composition/verify.mjs /absolute/baseline /absolute/candidate /absolute/tools /absolute/chrome-headless-shell
```

See the [Fetch Standard](https://fetch.spec.whatwg.org/#dom-response), [Streams Standard](https://streams.spec.whatwg.org/) and [Node Web Streams](https://nodejs.org/api/webstreams.html#readablestreamfromiterable) for the underlying standard APIs.
