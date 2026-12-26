# Prepare ordered report rows in a bounded window

Stream a report in input order while overlapping a few independent detail reads. The application chooses the window size. Lume SSR still asks for one iterator result per pull and does not know how many data loads the iterator starts.

Given a finite list of IDs and a loader that accepts an AbortSignal, [rows.mjs](rows.mjs) implements a small ordered window. Use it as the source of a normal sequenceResponse:

```js
import { h, raw, sequenceResponse } from 'lume-ssr';
import { orderedWindow } from './rows.mjs';

function report(ids, loadDetails, signal) {
    return sequenceResponse(work => orderedWindow(ids, loadDetails, work, 3), {
        signal,
        before: () => raw('<ol>'),
        render: row => h('li', null, row.name),
        after: () => raw('</ol><p>Report complete.</p>')
    });
}
```

1. Opening the response and reading its shell do not start a load. The first row read fills the window with up to three jobs.
2. Wait for the oldest job and yield its value, even if later jobs finish first. Keep completed but unconsumed results inside the same window. Do not refill just because a background job finishes.
3. On the next iterator read, fill the empty slot before waiting for the next ordered result. A known later rejection is observed immediately but becomes the report error at its ordered turn; a refill can start before that failure is delivered.
4. On a failure or early return, abort the remaining cooperative loads and wait for their outcomes in the iterator's finally block. The local controller also follows the renderer's signal so cancellation can interrupt a pending next(). Leave exhausted work alone.

Each started promise has a rejection handler from the beginning, rather than waiting for its turn to attach one. This is important when a later load rejects while an earlier row is slow. The application remains responsible for real cancellation, shared-resource release and data consistency; an uncooperative driver can hang cleanup. A count bound is not a byte bound and does not bound the ID list, caller's other I/O, the total of simultaneous HTTP reports or transport buffers. Limit requests against actual service and pool capacity; prefer a join or batch fetch over N+1 detail reads when it is appropriate.

## Run the local example

Install the packed library in an empty ESM project and copy the four .mjs files into a subdirectory. Run from there with Node 18.20.8 or 24.24.0:

```sh
node server.mjs
# Open the printed loopback URL, optionally with ?mode=sequential or ?mode=eager.
node --unhandled-rejections=strict verify.mjs
# Optional real browser check (install playwright@1.64.1 in the consumer).
node verify-browser.mjs /path/to/chrome-headless-shell
```

The fixture uses a finite 12-item catalog with heterogeneous 15–90 ms read-only simulated detail delays, implemented with [abortable Node promise timers](https://nodejs.org/download/release/v18.20.8/docs/api/timers.html#timers-promises-api). It is not a database or a network service benchmark. All modes use the same sequenceResponse and HTML mapper. The sequential control has window 1, bounded has window 3, and the eager control launches the known 12 tasks and waits for [Promise.all](https://tc39.es/ecma262/multipage/control-abstraction-objects.html#sec-promise.all) before yielding any rows. The latter has a signal-specific 12-listener ceiling for this finite Node timer control (no global limit change). It is not a recommendation to run unbounded work.

## Observed results

Six fresh strict runs on the approved installed 0.7.2 pack (three per Node18.20.8 and24.24.0), three round-robin trials of each mode per run. Every complete response has the identical 570-byte HTML, exact escaped literal data and completion footer. The browser check uses Chrome156.0.8078.4/Playwright1.64.1, JavaScript disabled, and verifies the same twelve ordered text entries, no script or marker, and the footer. The CSP forbids scripts.

| Node | Producer | Peak in-flight / prepared ahead | Median shell (ms) | Median first row (ms) | Median complete (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| 18 | Sequential | 1 / 1 | 2.1 | 82.8 | 517.2 |
| 18 | Bounded | 3 / 3 | 3.4 | 84.4 | 311.9 |
| 18 | Eager | 12 / 12 | 2.5 | 95.8 | 95.9 |
| 24 | Sequential | 1 / 1 | 2.8 | 82.8 | 512.4 |
| 24 | Bounded | 3 / 3 | 1.5 | 82.0 | 309.8 |
| 24 | Eager | 12 / 12 | 2.7 | 93.1 | 93.2 |

The three-slot window ended this workload sooner than sequential and had a similar first row. Eager finished fastest, but started all twelve loads and did not release the first row until all had completed. A slow earlier item can hold ready later results and leave available capacity unused; this is a deliberate order/space tradeoff. These are illustrative local HTTP/timer medians from shared-host runs, not a renderer speedup or a latency, memory or production throughput guarantee.

Paused direct reader: the first row left two completed results in the window, and additional waiting started no more jobs. A new read started exactly one more job; cancel aborted that held job and released once. Cancel after shell alone opened no cursor. A later rejection while the first row was held was safely observed in strict mode both when discarded by cancellation and when delivered in order. Actual socket disconnect while all launched loads were held canceled 1, 3 and 12 jobs respectively, no rows and one release per cursor. The committed 202 bounded failure delivered only its shell and first three rows, then transport truncation with no footer; one load failed and two held loads were canceled. All started tasks were accounted for, with zero live at release. HEAD created no cursor for any mode.

See [raw timing trials and invariant counts](evidence.json) and [browser text receipt](browser-evidence.json). The invariant counts and HTML hash reproduce exactly; elapsed times naturally vary. No new renderer API or dependency.
