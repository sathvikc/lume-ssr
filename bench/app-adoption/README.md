# What separates Lume SSR, Kita and Preact in a server-rendered app?

**Verdict:** All three can deliver the same useful, script-free app. Lume's strongest distinction is a standalone, dependency-free HTML renderer with an explicit ordered Web Stream API. Kita is a strong direct-string alternative; Preact is the stronger fit when the same component tree also needs client reconciliation. Do not market native forms or early HTML as exclusive Lume features.

## Feature comparison

| Capability | Lume SSR 0.5.2 | Kita HTML 5.0.3 | Preact 11.3.0 + SSR 6.8.4 |
| --- | --- | --- | --- |
| Render model | HTML values, component functions | Direct strings, component functions | Virtual nodes, server serializer |
| Dynamic text child escaping | Default; root strings and raw() trusted | Opt-in safe attribute or escapeHtml; XSS checker available | Default text escaping; explicit trusted HTML escape hatch |
| Native forms and script-free HTML | Yes | Yes | Yes, without hydration |
| Finite ordered async rows | renderSequence returns Web Stream | Manual generator + native transport | Manual generator + native transport |
| Independent out-of-order regions | Suspense; inline swaps, optional nonce | Suspense; Node Readable and swap script, request ID / adapters | Suspense; Web and Node streams, nonce, Web signal / Node abort |
| Client component state/hydration | Not supplied | Not supplied | Preact's main strength |
| Server integration | Standard strings/Fetch Response/streams; no routing | Framework integrations, custom HTML attribute typing | Server renderer and broader Preact ecosystem |
| Installed production package graph | 1 package, no runtime/peer dependencies | 2 packages including csstype used for types | 2 packages, Preact and render-to-string |

The independent-region APIs are inspected from pinned declarations and official docs, not executed in this fixture. No claim that Kita cannot cancel through its adapters or that Preact cannot stream without hydration. Lume's default escaping is not sanitization, URL validation or an authorization policy. Kita's XSS checking is valuable; this small app deliberately uses explicit escapeHtml rather than installing its optional checker. Prior [mixed static benchmark](../mixed/README.md) found Kita faster on two common static views, Preact faster on dense escaped text, and Lume faster on long sparse-escape text. There is no universal winner.

## A working app, not a feature checklist alone

The same fictional workshop lookup has a native GET form and an ordered stock report. Each report sends the table heading, complete rows and a completion note. It uses a cooperative producer, real Node loopback HTTP with drain and request abort, and no client scripts or compression. There are four approaches: Lume renderSequence, a direct Lume async generator, Kita's actual string factory with escaped text, and Preact's h/renderToString in the same direct generator. The direct generator is a strong baseline, not an artificial buffered competitor. For all engines the report must be fully buffered if the final status depends on every row succeeding.

Actual Chrome for Testing 156.0.8078.4 at 390 CSS px (Playwright 1.64.1) checked native search submission with JS enabled and disabled for each approach. All eight checks per browser run preserved the untrusted-looking text, literal `&copy;`, quote and Unicode in both visible text and input value, with zero img/script elements. The table heading became visible while row1 was actually held by the server. After release, four rows and completion note appeared. Body scroll width374 at viewport390 in these fixtures; not an accessibility or physical-mobile certification.

| Measured HTTP behavior | Lume sequence | Lume manual | Kita manual | Preact manual |
| --- | ---: | ---: | ---: | ---: |
| Actual shell bytes before row1 | 321 | 321 | 321 | 321 |
| Four-row completed bytes | 709 | 709 | 704 | 706 |
| Late failure, committed200, two rows/no footer | 507 | 507 | 502 | 504 |
| Cancel while row1 held: release/abort/rows | 1/1/0 | 1/1/0 | 1/1/0 | 1/1/0 |
| 128 ×32KiB, paused rows (primary / fresh) | 120/120 | 122/128 | 128/120 | 122/128 |
| 512 ×32KiB, paused rows (post-primary) | 122 | 120 | 122 | 122 |

Every completed stream matched its own buffered representation byte-for-byte. HTML entity and empty-attribute spellings differ between engines; the real browser verified equivalent visible content and values, not identical serialization. HEAD created no report source, preflight500, buffered failure500, invalid400, missing404, unsupported method405. All wire responses included the same explicit content type, no-store and script-blocking CSP. The late failure gate waited until row2 was received before deliberately failing; the client observed incomplete HTTP transfer and no completion marker. A separate held client disconnect released its cooperative source once, with zero data rows. These are application and adapter controls, not security guarantees from any renderer.

The 4MiB transport gate **failed intermittently**: loopback socket buffers absorbed all128 rows in three of eight recorded approach-runs. A separate 16MiB sensitivity stopped at120–122/512 rows for every approach, stayed there while a sibling search completed, then resumed to exact16,812,264–16,812,269-byte output. All used 256 drain waits. The test originally failed at the stricter gate before all cases were captured; the verifier was changed to retain exhaustion as a result. The larger test was chosen afterward, not independent confirmation. No proof of a universal buffer bound or Lume-only advantage. The full [receipts](evidence/) record sampled heap/RSS and response writable lengths after waits. Fresh 4MiB RSS was117.1–119.8MiB, fresh 16MiB135.4–147.6MiB; all libraries are loaded and memory sampling covers the server and harness, not the Chrome process. One run each is not renderer allocation evidence or a memory ranking. Sequential primary RSS is order-confounded; don't rank it. No latency or throughput ranking was attempted.

## What should we build next?

- Make the ordered Web Stream path the easiest documented option for Fetch-based and script-free apps. It already handles cooperative iterator lifecycle and UTF-8 across fragment boundaries. In this Node-only app, direct `for await` plus drain is equally practical: the common app is 86 nonblank/noncomment lines, the entire four-way adapter is14, and the manual branch is one return line versus the Lume branch's three lines. This is not a line-count win; the value is standard stream consumption, shared edge/server semantics and a reusable tested cleanup contract.
- Improve an evidence-backed developer workflow rather than clone Preact hooks, hydration or Kita's framework adapters in core. Keep native forms, explicit request data and portable rendering; the app still owns routing, data, authorization and error status. Better support for typed reusable server views and guided production integration should earn changes only when real friction is reproduced.
- Maintain independent progressive regions as a distinct optional enhancement, not the default report path. A static final page without JS and a live out-of-order swap are different requirements. Compare competing Suspense features in a dedicated equivalent contract, not against this ordered stream.

## Reproduce

From repository root, use Node24.24.0 (Kita requires Node20.13+):

```sh
npm pack --ignore-scripts --pack-destination bench/app-adoption
cd bench/app-adoption
npm ci --ignore-scripts
npm install --no-save --offline --ignore-scripts ./lume-ssr-0.5.2.tgz
node --unhandled-rejections=strict verify.mjs - # HTTP only
node --unhandled-rejections=strict verify.mjs /absolute/path/to/chrome-headless-shell
for engine in lume manual kita preact; do
  node --unhandled-rejections=strict verify.mjs /absolute/path/to/chrome-headless-shell "$engine"
done
for engine in preact kita manual lume; do
  APP_ROWS=512 node --unhandled-rejections=strict verify.mjs - "$engine"
done
```

The installed Lume tarball SHA256 is `bdc30c7b10bef4fe5319c5ddc5d64918a6d6dcaaff7f6be0a26ba31e122a90c4`. Chrome for Testing Linux x64 [official artifact](https://storage.googleapis.com/chrome-for-testing-public/156.0.8078.4/linux64/chrome-headless-shell-linux64.zip) SHA256 `c3e50596aef52c58f8fda3c6b3411c33d34c88b177b3ed1c2243359fd3b8ba20`; launch with sandbox enabled. The [original protocol](PROTOCOL.md) and [post-primary sensitivity](SENSITIVITY.md) distinguish frozen gates from follow-up. This is local synthetic data only, no live deployment, production traffic, or runtime dependencies added. Browser/browser-tool libraries are benchmark-only.

Primary references: [Kita string and escaping model](https://html.kitajs.org/guide/introduction), [Kita safe attribute](https://html.kitajs.org/guide/xss/safe-attribute), [Kita Suspense](https://html.kitajs.org/guide/async/suspense), [Kita integrations](https://html.kitajs.org/integrations/overview), [Preact SSR](https://preactjs.com/guide/v11/server-side-rendering/), [Node writable backpressure](https://nodejs.org/api/stream.html#writablewritechunk-encoding-callback), [Lume ordered streams](../../docs/api-streams.md#rendersequenceopen-options). Pinned package declarations were inspected for streaming/abort/nonce options; benchmark lock fixes the exact versions. The existing renderer stays unchanged.
