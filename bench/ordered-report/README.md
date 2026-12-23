# Ordered report comparison

This local experiment compares a finite inventory cursor using the packaged
ordered-report recipe, buffered Lume rendering (array and incremental-string
baselines), and the actual async-iterable path of jsx-async-runtime 4.0.1
(JAR). The core itself has no added iterator API or dependencies.

## Reproduce

From the alpha.11 checkout, use an empty temporary consumer. The checked
lock expects the local alpha.11 tarball; if a different npm version creates
different tar bytes, verify the exact source commit and regenerate that
local lock rather than overriding integrity checks.

~~~sh
root=$(pwd)
scratch=$(mktemp -d)
npm pack --ignore-scripts --pack-destination "$scratch"
cd "$scratch"
cp "$root"/bench/ordered-report/{package.json,package-lock.json,measure.mjs,peer.mjs,http-browser.mjs,portable.mjs} .
npm ci --ignore-scripts --no-audit --no-fund
cp node_modules/lume-ssr/examples/ordered-report/* .
node --expose-gc --unhandled-rejections=strict measure.mjs
npx playwright install chromium firefox
node --unhandled-rejections=strict http-browser.mjs
node portable.mjs
# Optional native Fetch HTTP and Web Standards verification:
bun portable.mjs
deno run --cached-only --node-modules-dir=manual --allow-net=127.0.0.1 portable.mjs
~~~

The Chromium executable can be selected with REPORT_CHROMIUM_PATH. Use
REPORT_BROWSERS=chromium or firefox to run one browser, or none for HTTP-only
checks. JAR is installed only in this comparison consumer, not the library.

## Observed alpha.11 results · 2026-12-23

The actual installed package was alpha.11, SHA256
1850dfe7a4ad84ba0cd0b206a0b242da440473bb564844cb3c608540c836362e.
All report source came from that pack. Node 24.24.0, Linux x64, pinned JAR
4.0.1. See [result.json](result.json) for the raw samples and assertions.
The delayed comparison uses three rows with 75 ms each, in three rotated
rounds; the finite comparison uses 50,000 rows with a zero-delay in-memory
producer and immediate hash sink, three isolated subprocesses per mode.
Every mode produced byte-identical complete documents: 840 bytes for three
rows and 5,037,842 bytes for 50,000 rows.

| Mode | Rows produced before any read (finite 16) | First chunk, delayed (ms range) | First row (ms range) |
|---|---:|---:|---:|
| Lume buffered array | 16 | 226.4–229.1 | 226.4–229.1 |
| Lume buffered incremental concat | 16 | 225.5–229.5 | 225.5–229.5 |
| Lume pull-controlled ordered | 0 | 0.21–1.05 | 75.8–76.7 |
| JAR direct async iterable | 16 | 0.31–8.29 | 75.0–79.9 |

After consuming only the ordered shell the cursor had still requested zero
rows. After the following four reads, with 25 ms idle between them, its
requests were exactly 1, 2, 3 and 4. Cancelling released it without fetching
a fifth row. The raw JAR stream had already produced all 16 rows when the
reader had only consumed its shell. That is consistent with the pinned
installed JAR source: dist/render/jsx-to-stream.js begins rendering in start,
dist/utils/writer.js flushes by enqueueing rather than checking demand, and
dist/render/render-element.js iterates async input in order. This is a
specific 4.0.1 source/result observation, not a general statement about all
future implementations. See the [JAR package](https://www.npmjs.com/package/jsx-async-runtime/v/4.0.1)
and its [source repository](https://github.com/jeasx/jsx-async-runtime).

| Mode | 50k chunks | Observed sampled heap bytes (range) | Process maxRSS KiB (range) |
|---|---:|---:|---:|
| Lume buffered array | 1 | 91,186,840–108,518,528 | 167,672–171,880 |
| Lume buffered incremental concat | 1 | 95,268,296–107,578,232 | 172,204–176,912 |
| Lume ordered | 50,002 | 13,092,616–13,332,584 | 57,960–59,548 |
| JAR | 50,002 | 13,144,768–13,584,776 | 57,128–58,320 |

All large-run SHA256 values matched
d7bf048d4a5c347d7d8e8358a0b58b5f5a033efee8111e0b98972c21a851124e.
The immediate-consumer JAR memory sample was comparable to ordered Lume.
The two buffered fixtures retain the whole document; the concat alternative
avoids the SafeString array but still accumulates the complete string.
Heap is sampled periodically, not a proof of a strict memory ceiling;
maxRSS is the whole Node subprocess, including imports and runtime. CPU,
GC, V8 string representations and sink timing influence these numbers.
Duration ranges (raw result) include instrumentation and byte hashing. No
general renderer or application throughput ranking follows. The slow/no-read
experiment demonstrates source production behavior, not exact network
buffer size or real database memory.

Lifecycle assertions: no opening on pre-abort, cooperative cancellation of
a pending row before any item yields, external abort with original error,
an acquired cursor returned without next() when acquisition synchronously
aborts the request, cleanup rejection returned to the cancelling reader,
and empty/error cases. The raw peer's cancel returned before its deliberately
gated non-cooperative item; its iterator finally ran after gate release.
The ordered recipe closes the pending read but its cancel promise awaits
return() cleanup, so an ignored signal also requires producer cooperation.

Independent review reproduced a missing acquisition handshake in the first
alpha.11 example: explicit reader.cancel from inside the synchronous factory
resolved while the newly acquired iterator's return was still gated. The
corrected recipe schedules cleanup after synchronous acquisition and waits
for return, including a rejected return. The buffered for-await loop also
did not return a custom iterator when next threw, and could request one row
if the factory itself aborted. The corrected buffered path checks abort
before requesting rows and explicitly closes unfinished acquired cursors on
failure, preserving the primary error while logging secondary cleanup
failure. The rerun assertions confirm exactly one return per failed/cancelled
cursor, no next after an aborted acquisition, and cancellation before or
after the shell (but before a row) opens no cursor. A failed factory must
release resources that it did not hand to the app. Non-cooperative pending
next/return can still delay cleanup; these fixes do not prove driver release.

### Actual HTTP and browser parsing

[http-browser.json](http-browser.json) contains the raw loopback results.
With three rows delayed 120 ms each, the first HTTP chunk arrived at
367.2 ms for buffered, 7.2 ms for ordered and 6.8 ms for JAR in the recorded
run. Both streaming modes first delivered just the shell; all documents
were identical and finished at approximately 369–378 ms. These are local
observations, not production TTFB predictions.

Preflight returned 503 without a cursor. Buffered row failure returned
500 before a report body. Both streaming row failures had already committed
200; the HTTP body read errored after the first row and no success footer
was present. A client abort/disconnect released the delayed cooperative
cursor without yielding a row for each mode. The HTTP adapter forwards
its own disconnect signal to all modes, including JAR: raw JAR's
cancellation does not itself abort a pending external operation.

Real Chromium 158.0.8127.0 and Firefox 162.0.1, JavaScript disabled:
both formed a valid table with exact row order, headers, escaped malicious-looking
fixture text, no script and a completion marker. For four rows delayed
220 ms, both browsers' DOM had thead before any row was produced by either
streaming mode (about 45–116 ms from navigation). The buffered case had
all four rows and the completion marker when thead was observed
(about 951–1,004 ms). This is observed DOM availability, not first paint.
Closing each browser's ordered tab disconnected the HTTP response and
released the pending cursor before any row yielded.

Corrected direct Web Streams/Response, concurrent isolated cursors, cooperative
cancellation and explicit acquisition cleanup regression passed in Node 18.20.8, 20.20.2, 22.24.0, 24.24.0, Bun 1.5.0
and Deno 2.9.10. Native Bun and Deno Fetch HTTP also delivered the report
and observed client cancellation with requested=1, yielded=0, released=1,
aborted=1; Deno emitted its existing legacy signal/cancellation warning.
The corrected Node HTTP adapter was independently rerun on Node 24; the
initial alpha.11 adapter was also exercised on all four supported Node versions. WebKit, proxies, compression buffering, real authentication,
database cancellation semantics and managed edge deployment were not tested.

### Decision

The native recipe met the ordered/script-free use case without changing
Lume-SSR. Its useful difference from the pinned direct peer is demand-driven
cursor consumption and an explicit cooperative cancellation contract,
not syntax novelty or a general speed win. Prefer buffering small results
when status depends on completion; prefer the explicit stream recipe
for finite report cursors when early HTML matters. JAR is a valid direct
async-iterable alternative where its eager behavior and producer lifetime
fit. Keep the app's cursor and preflight policy outside the renderer.
Measure another independent workflow before adding a public ordered-stream
primitive.
