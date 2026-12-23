# Lume-SSR: competitive landscape and product roadmap

**Research baseline:** December 23, 2026 • [0.1.0-alpha.9 at ada362bd](https://github.com/sathvikc/lume-ssr/tree/ada362bd1fa54a833d03319b54811627f8b2d1e7) • Research only; no implementation or release is implied.

## Executive decision

**Build an HTML rendering layer that teams can adopt inside an application they already have, not another application framework.** The promising workflow is one typed JSX function generating initial HTML on the server and re-rendering a small region in the browser after data arrives. Existing routing, authentication, data fetching, styles and hosting remain in place. Noninteractive pages ship no JavaScript; interactive regions can load explicit modules without a whole-page component runtime or mandatory Lume.js.

The [vision](../../design/VISION.md), [core philosophy](../../design/CORE_PHILOSOPHY.md), [design decisions](../../design/DESIGN_DECISIONS.md) and [evolution record](../../design/EVOLUTION.md) already define standard HTML, portable JavaScript and independent use alongside Lume.js. This report preserves those principles. Kita, Hono JSX and especially jsx-async-runtime (JAR) already solve portions of this problem. Shared JSX is not a unique invention. Earn adoption with correctness, simpler integration, measurable lifecycle behavior and a small optional client integration.

**Develop the integration guide first.** Show when to keep rendering on the server and when sharing one typed function with the browser pays off. Test that choice before designing a loader. Preserve the small rendering core, the current permissive JSX path and the ability to use native HTML alone.

## 1. Audience and product hypothesis

| Audience | Job to be done | Lume advantage to prove | Not a promise |
| --- | --- | --- | --- |
| Existing JS backend/API team | Render fragments/pages safely without introducing a template language | Pure JSX functions, plain JS factory, strings/streams/Fetch | Built-in auth, ORM, routing |
| Server-rendered dashboard or internal tool | Native forms, table rows and partial refreshes | Straightforward server integration and opt-in modules | Complete UI framework or SPA replacement |
| Content/e-commerce/design-system team | Small interactive region with shared server/client markup and CSS | One function, native fallback, incremental adoption | Compatible React/Preact component objects |
| Static/email HTML generation | Generate readable/portable HTML | HTML strings without runtime JS | Specialized email CSS inlining or full SSG framework |

The adoption fixture is a fictional shopping cart: initial HTML is useful without JavaScript; later JSON modifies a small display region using the same markup function. A native cart link remains usable. Prefer a richer UI runtime for continuously interactive complex state, keyed updates, editors, animations or dependency on an existing component ecosystem.

There are three distinct products: HTML generators, interactive UI renderers, and application frameworks. Lume competes in the first, may offer useful helpers at the boundary of the second, and does not need to compete in the third.

## 2. Evidence of developer and organizational needs

The [2025 State of JS methodology](https://2025.stateofjs.com/en-US/about/) reports 13,002 voluntary responses (September 24–November 10, 2025; published February 3, 2026). Open-answer coded topic counts illustrate friction, not demand percentages or population-wide prevalence.

| Survey | Coded topics | Implication (inference) |
| --- | --- | --- |
| [Front-end frameworks](https://2025.stateofjs.com/en-US/libraries/front-end-frameworks/) | Cognitive overload 1,066; ecosystem issues 759; breaking changes 274; performance 235; state management 215; bloat 173; dependencies 133; SSR 118 | Fewer abstractions, stable contracts, clear and lightweight integration |
| [Meta-frameworks](https://2025.stateofjs.com/en-US/libraries/meta-frameworks/) | Cognitive overload 462; Next.js issues 302; server/client communication 202; breaking changes 115; lock-in 107; deployment 99; performance 95 | Explicit boundaries, independent host, portable output |
| [Back-end frameworks](https://2025.stateofjs.com/en-US/libraries/back-end-frameworks/) | Lack of all-in-one framework 144; cognitive overload 121 | A small primitive still needs cohesive, tested integration recipes |

The [2026 Stack Overflow survey](https://survey.stackoverflow.co/2026/methodology) has 30,903 valid respondents overall and 10,281 answering the web-technology question. Extensive past-year use: React 41.5%, Next.js 20.6%, Express 15.6%, Astro 6.2%, htmx 5.4%, Hono 2.8%, Preact 1.9% ([responses](https://survey.stackoverflow.co/2026/technology/data/web-framework)). Admired among users: Astro 58.8%, htmx 55.9%, Hono 51.2%, React 46.7%, Next.js 39.3% ([desired/admired](https://survey.stackoverflow.co/2026/technology/data/da-webframe)). Astro's extensive-use share was 3.0% in 2024 and 4.5% in 2025 on the [survey trend chart](https://survey.stackoverflow.co/2026/technology/data/web-framework-timeseries). These samples indicate interest in alternatives, not market share; Hono data covers its entire framework, not JSX specifically. The data cannot establish islands caused Astro adoption or that enterprises demand a standalone renderer.

### Actual company evidence

Evil Martians' [September 8, 2026 engineering account](https://evilmartians.com/chronicles/golden-switch-or-migrating-from-gatsby-to-astro-in-under-9-days) reports selecting Astro to reduce migration risk by preserving React components and existing hosting, moving routes gradually, reducing GraphQL coupling, and refining selective hydration. Their decompressed same-origin homepage JS (headless Chromium, no scroll, excluding route prefetch) dropped from 1,280.9 KB (Gatsby) to 1,018.0 KB (cutover) and 496.9 KB (after further optimization); mobile Lighthouse improved 66 to 90. This 61% JS reduction includes follow-on work such as deferring search, so it is not an isolated framework performance comparison. The company valued gradual adoption and familiar tooling, not merely a faster template function.

Lume can provide a small independent integration path. It cannot claim Astro-style preservation of React component rendering without explicit integration.

### Must-haves vs optional features

For this product, core requirements are parser-correct HTML, context-appropriate trust boundaries, typed standard JSX, isolation, clear cancellation/failure semantics, runtime portability, versioned docs, tests and reproductions, and accessible examples with native fallbacks. [OWASP XSS guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html), [NIST SSDF](https://csrc.nist.gov/Pubs/sp/800/218/Final), and [WCAG 2.2](https://www.w3.org/TR/WCAG22/) are useful acceptance guidance; they do not certify a renderer or guarantee applications are secure/accessible. Applications own auth, CSRF, URL/CSS/raw markup trust, CSP headers, cache and telemetry.

Useful additions: native modules for lazy enhancement, server-fragment recipes, optional strict types and error reporting. Framework conveniences are not automatically renderer gaps.

## 3. Feature comparison: direct renderers

Pinned benchmark versions were Lume alpha.9, Hono 5.0.5, Kita 5.0.3, jsx-async-runtime 4.0.1, React/DOM 19.3.1, Preact 11.3.0 with preact-render-to-string 6.8.4. Some documentation lags patch releases: Kita 5 was already released ([5.0.1 release](https://github.com/kitajs/html/releases/tag/@kitajs/html@5.0.1), December 20; [prior 4.2.13](https://github.com/kitajs/html/releases/tag/@kitajs/html@4.2.13)); do not treat v5 as upcoming or Preact v10 bugs as current v11 behavior.

All six server paths cover the basic job of typed JSX, synchronous HTML and escaped text (explicitly enabled for Kita). All also have an async path, with different component contracts. These are common capabilities in this selected set. The surveys do not measure demand for any one renderer API.

**F** available; **P** partial, constrained or different semantics; **E** external recipe/library/adapter; **N** excluded/not applicable/non-goal; **U** unverified. These are capability labels, not scores. Source and docs are not proof of every runtime case.

| Capability | Lume alpha.9 | Hono server | Hono DOM | Kita 5 | JAR 4.0.1 | React 19.3 | Preact 11 + SSR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Typed JSX | F permissive | F | F | F rich | F known + custom | F external types | F bundled types |
| Fragments/sync string | F | F | E server | F | F | F | F |
| Async buffered render | F recursive | F | E | F | F promises/iterables | F prerender, not renderToString | F async renderer |
| Streaming cursor/async iterable child | N | U | N | U | F ordered | U direct SSR | U |
| Plain JS factory | F h | F jsx | F | F | F createElement | F | F |
| No default client JS | F | F | N | F | F | F static | F static |
| Progressive streaming | P out-of-order/placement | P experimental | N | F Node Suspense | F ordered, no swap scripts | F Suspense | F Node/Web |
| Resolved script-free path | F progressive:false | F | N | F await | F string render | F prerender | F async render |
| Nonce for generated stream JS | F | P experimental | N | P default swap lacks nonce | N | F | F Node/Web |
| Renderer cancel/abort | F signal/cancel, app work separate | P cancel flag | N DOM unmount instead | P request cleanup | P stops after pending await | F | F Node abort, Web signal/cancel |
| Demand-driven output encoding | F output only | P eager start | N | P eager boundary pushes | N slow reader queues | U | P Web eager start |
| Error recovery | P Suspense callback | P experimental boundary/onError | P runtime | P promise rejection/timeout | P caller catches | P SSR callbacks/Suspense, client boundaries | P stream callbacks/client recovery |
| Escape text by default | F child, trusted-root exception | F raw escape hatch | F DOM | N explicit safe/escape | F raw wrapper | F | F |
| Validate URL interpretation | E caller | E caller | U | U | E caller | P selected schemes | U |
| Context/state/memo | N props only | F context/memo | F hooks/signals | N props | P request-local this, no hooks | F | F |
| Shared component browser | F tested fixture; not UI runtime | P DOM package integration | F | P CJS/build, unverified browser | F documented, untested here | F DOM; string SSR browser discouraged | F browser string/DOM documented |
| Hydration of server DOM | E separate runtime | E see DOM | P hydrateRoot mounts afresh | E | E | F | F |
| Lazy per-component activation | E recipe | E HonoX | E HonoX | E | E | E framework/explicit root | E framework/explicit root |
| Native Fetch Response | F htmlResponse | F c.html in Hono | N | E wrap | E TextEncoderStream + Response | E wrap stream | E wrap stream |
| Installed deps/peers | 0/0 | 0/0 | same Hono | csstype type package | 0/0 | DOM peer React + scheduler | SSR peers on Preact, inverse optional |
| Routing/session/cache | E host | F Hono middleware | E | E host/plugins | E host/Jeasx | E | E |
| Accessibility support | P six opt-in warnings | U | U | U | U | P diagnostics | P v11 accessible attr types |

### Closest direct peer: jsx-async-runtime (JAR)

[v4.0.1 release](https://github.com/jeasx/jsx-async-runtime/releases/tag/v4.0.1) and [version-pinned README](https://github.com/jeasx/jsx-async-runtime/blob/v4.0.1/README.md) establish that JAR has native ESM, zero runtime deps, server/browser rendering, sync fast path, explicit trusted HTML wrapper, promises and async iterable children. Its separate Jeasx framework is not necessary. JAR streams in input order without injecting swap scripts; its docs explicitly state that slow readers may queue up to a whole page, and cancellation can await pending operations. Its optional `this` context and renderer override are caller-supplied. Create fresh context per request. It escapes ordinary root strings. Components run in order, so start independent fetches up front to avoid a waterfall. Cancellation can close an active async iterator once its pending operation settles. Use version-pinned README, not older Jeasx documentation, for 4.0.1 semantics.

Lume evaluates JSX calls eagerly. Its [stream implementation](../../../src/core/stream.js) combines byte Web streams, demand-driven output encoding, AbortSignal, out-of-order Suspense and a Fetch response helper. Choose JAR when a long ordered feed or early script-free delivery matters more. Test Lume when a slow first panel would otherwise hold up a useful second one and scripts are acceptable. Neither model bounds the memory used by application work.

### Kita

[Kita escaping design](https://html.kitajs.org/guide/xss/explicit-escaping): the `safe` prop escapes child text. Escape dynamic attribute values separately. The scanner helps catch omissions. The benchmark measures the combined implementation and cannot attribute a speed difference to wrappers alone. [Compatibility](https://html.kitajs.org/guide/reference/compatibility): CommonJS, Node >=20.13. Current guidance requires TypeScript 7.1+ for the CLI scanner (Node 22+), lists no scanner on TS 7.0 and a deprecated plugin on TS 6. The [5.0.3 Suspense source](https://github.com/kitajs/html/blob/%40kitajs/html%405.0.3/packages/html/src/suspense.ts) uses Node streams and request IDs. Boundary writes push as results arrive, with inline calls lacking a nonce in the default template. The [error boundary](https://github.com/kitajs/html/blob/%40kitajs/html%405.0.3/packages/html/src/error-boundary.ts) handles rejected children and optional timeouts. Synchronous throws during eager child creation still need a caller catch. Installed Kita 5.0.3 depends on csstype. [Kita's design](https://html.kitajs.org/guide/jsx/design-decisions) rejects context for explicit props; [type extensions and integrations](https://html.kitajs.org/llms.txt) suggest type-only extension and host recipes for Lume. Compare equivalent escaping, not unchecked interpolation versus safe output.

### Hono

[Hono JSX](https://hono.dev/docs/guides/jsx) supports async components, context/memo, metadata hoisting, experimental Suspense/ErrorBoundary and nonce configuration; [client components](https://hono.dev/docs/guides/jsx-dom) add browser DOM updates and hooks/signals. The exact [5.0.5 stream source](https://github.com/honojs/hono/blob/v5.0.5/src/jsx/streaming.ts) starts/enqueues eagerly (no pull/demand gate or signal option in this renderer), cancellation flips a flag, and onError callback is available. This is source inspection, not measured application memory. Its [hydrateRoot](https://github.com/honojs/hono/blob/v5.0.5/src/jsx/dom/client.ts) calls `createRoot(element).render(reactNode)` through a local root. The initial [DOM render](https://github.com/honojs/hono/blob/v5.0.5/src/jsx/dom/render.ts) builds a fragment and calls `replaceChildren`. Do not assume existing input nodes or selection survive. Hono 5.0.5 declares Node >=22.12.0 in its [installed manifest](proof/bench/fresh-footprint.json). A developer's [November 2025 resolved question](https://github.com/orgs/honojs/discussions/4547) on connecting SSR and client components in an existing API is an example of integration friction, not prevalence evidence. Hono's broad middleware makes it a compelling choice if already adopted; merely offering a smaller standalone library is not sufficient.

### React, Preact

React [renderToString](https://react.dev/reference/react-dom/server/renderToString) doesn't wait for async data or stream; [prerender](https://react.dev/reference/react-dom/static/prerender) and [Web stream SSR](https://react.dev/reference/react-dom/server/renderToReadableStream) are distinct mechanisms. [Server Components](https://react.dev/reference/rsc/server-components) require their own framework/bundler/protocol integration, not ordinary async string components. [hydrateRoot](https://react.dev/reference/react-dom/client/hydrateRoot) needs matching markup/lifecycle cleanup; static markup cannot hydrate ([static API](https://react.dev/reference/react-dom/server/renderToStaticMarkup)), and using React's server string renderer in a browser adds unnecessary overhead. [Preact v11 SSR](https://preactjs.com/guide/v11/server-side-rendering/) supports sync/async strings and Node/Web streams; [types](https://preactjs.com/guide/v11/typescript/) provide per-element declarations/augmentation. For React streaming, distinguish shell failure from recovery within Suspense. Ordinary [React Error Boundaries](https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary) do not catch server render errors. In Preact SSR 6.8.4 the [Web entry](https://github.com/preactjs/preact-render-to-string/blob/v6.8.4/src/stream.js) accepts a nonce and signal, handles reader cancellation and encodes on write from `start`. The [Node entry](https://github.com/preactjs/preact-render-to-string/blob/v6.8.4/src/stream-node.js) exposes abort. [Pending boundaries](https://github.com/preactjs/preact-render-to-string/blob/v6.8.4/src/lib/chunked.js) may be handed to the client. Matching API names do not imply identical abort behavior.

Preact is a strong option for real interactive state; don't emulate it. Third-party JSX trees are not interchangeable. Integrate at HTML/DOM boundaries.

### Pinned Lume facts

The [package manifest](https://github.com/sathvikc/lume-ssr/blob/ada362bd1fa54a833d03319b54811627f8b2d1e7/package.json) defines 6 typed paths, ESM, Node >=18, no runtime/peer deps. [JSX source](https://github.com/sathvikc/lume-ssr/blob/ada362bd1fa54a833d03319b54811627f8b2d1e7/src/core/jsx.js), [root rendering](https://github.com/sathvikc/lume-ssr/blob/ada362bd1fa54a833d03319b54811627f8b2d1e7/src/core/render.js) and [API](https://github.com/sathvikc/lume-ssr/blob/ada362bd1fa54a833d03319b54811627f8b2d1e7/docs/api-reference.md) document escape-by-default ordinary children but trusted root strings and document slots. [Types](https://github.com/sathvikc/lume-ssr/blob/ada362bd1fa54a833d03319b54811627f8b2d1e7/types/index.d.ts) intentionally permit custom attributes via one common index signature; richer intrinsic per-element types would improve correctness/discoverability. Process-global plugins are trusted startup registration, not request-scoped state. Out-of-order Suspense still needs scripts, valid marker placement and synchronous registration. Renderer cancellation does not cancel arbitrary app promises. Tested local Node/Bun/Deno and browser environments do not establish managed-edge support or universal production safety.

## 4. Learn from Astro islands without becoming Astro

| Approach | Benefit | Cost/boundary | Fit |
| --- | --- | --- | --- |
| [Astro client islands](https://docs.astro.build/en/concepts/islands/) and [directives](https://docs.astro.build/en/reference/directives-reference/) | Per-component hydration on load/idle/visibility/media; client-only skips SSR | Build/compiler, UI renderer runtime, serializable props | Adapt explicit optional activation principle, not hydration machinery |
| [Astro server islands](https://docs.astro.build/en/guides/server-islands/) | Optional fallback in a cacheable shell, injected script fetches HTML from a generated route | Server adapter, encrypted serialized props, deployment keys, GET switches to POST for long URLs | Same-origin authenticated fragment/JSON endpoint recipe, host owns auth/cache |
| [HonoX](https://github.com/honojs/honox/blob/main/README.md) | Hono and Vite file routes, islands and bring-your-own renderer | Alpha framework conventions and build | Pattern for integration above renderer, reject automatic routes |
| [Fresh](https://usefresh.dev/docs/concepts/islands), [partials](https://usefresh.dev/docs/advanced/partials) | Preact islands with serialized props, state and partial server updates | Client/route framework | Learn selective refresh, not replicated state |
| [Qwik](https://qwik.dev/docs/concepts/resumable/) | Resume state, lazy first event | Optimizer, serialization/lifecycle protocol | Load only when useful; no custom resumability compiler |
| [Marko 6](https://markojs.com/docs/explanation/targeted-compilation), [fine-grained bundles](https://markojs.com/docs/explanation/fine-grained-bundling) | Compile separate HTML/DOM and prune static client code | New source language and compiler | Learn granular JS; do not adopt compiler |
| [htmx](https://htmx.org/docs/) | Server fragments with declarative request/swap behavior | Browser library, explicit endpoint and focus/CSP policy | Optional integration, not dependency/clone |

Astro's [framework component docs](https://docs.astro.build/en/guides/framework-components/) cover nonserializable function props/render props and multiple JSX renderer configuration. This is a deliberate boundary, not necessarily a bug. [Issue #18788](https://github.com/withastro/astro/issues/18788) from November 2026 reports React 19 Suspense content hidden under CSP/no JS; the fix [merged November 26](https://github.com/withastro/astro/pull/18848). Treat this as a historical integration example. It illustrates why script-free resolved buffering matters.

**First consider server HTML.** With an existing HTML endpoint the browser can reuse the server template indirectly and skip the renderer download. htmx already offers [request coordination](https://htmx.org/attributes/hx-sync/) and [focus handling for identified inputs](https://htmx.org/attributes/hx-swap/). Prefer that route when the server owns the display and the site already uses htmx. A shared browser template is most promising when an existing JSON API, local edits or repeated client-side filtering make another HTML round trip undesirable.

**Selective enhancement recipe:** native controls and links first, with a stable content region separate from its trigger/status. Load external ES modules on the relevant trigger (load, user interaction, viewport, idle or media). Validate same-origin JSON, abort stale fetches, preserve stable focus and usable fallback on errors. CSP needs explicit script/link policy rather than global Trusted Types bypass. HTML fragment endpoints can be swapped via native fetch or htmx; the app still owns authorization and caching. Alpha.9 Suspense streams within the original response. A server island needs another request. Leave lifecycle/loading policies in app code until two distinct fixtures establish real repeated logic and a measurable helper benefit.

## 5. Verified local proof and performance

### Cart: shared template, server and browser

The server and browser imported the same TSX module compiled by TypeScript 5.9.3 against packed alpha.9. Native ESM used an explicit browser import map. The compiled module hash matched. Node 24.24.0, Chromium 158.0.8127.0 and Firefox 162.0.1. **16/16 per run, twice before recovery and once after** (eight workflows per browser): static no JS, JS-disabled keyboard disclosure/navigation, delayed JSON and matching DOM/escaping/stable focus, 503 fallback/retry, malformed response, latest-wins with abort requested, stale body observed and final DOM current with cancellation suppressed, optional minified bundle. Installed package's 18 runtime/declaration/manifest Git blobs matched the exact source. The fixture CSP (same-origin scripts allowed) uses an import-map hash and external JS. This is not a hydration engine; stable controls live outside the replaced content region.

| Variant | JS requests | Decoded bytes | Computed gzip bytes | Actual Brotli body bytes | Browser-reported transferSize |
| --- | ---: | ---: | ---: | ---: | ---: |
| Static | 0 | 0 | 0 | 0 | 0 |
| Native ESM | 9 | 24,824 | 9,623 | 8,009 | 10,709 |
| Optional esbuild minified bundle | 1 | 6,247 | 2,738 | 2,447 | 2,747 |

Both browsers reported identical totals in fresh loopback browser contexts. These are complete fixture JS responses, not library-only bundles, full page or packet captures. Gzip computed separately; browser transfer includes estimated overhead; HTML/import map/JSON and non-JS assets excluded. Real cart/auth/mutations, production a11y, general focused descendant replacement, mobile devices, Trusted Types enforcement and competing-browser renderer measurements remain outside this proof. The module fetches JSON immediately on load. No test proves network cancellation or cleanup on unmount. The replaceable region contains links, so a focused descendant can still disappear. Lazy triggers and a general helper remain untested.

### Server renderer microbenchmarks

Exact pinned package tarball was 40,338 bytes for Lume (SHA256 937d692a3dc38c248bb3fc3407fad04812d49950b9faf6a41237f051cc5932fd); installed source, types and manifest checked against pinned archive. Node 24.24.0, V8 13.6.233.17-node.66, Linux 6.18.64 x86-64, Xeon Platinum 8573C shared cloud machine without CPU isolation. Two warmup runs, 12 rotated/interleaved rounds, 150,000/1,800/25,000 iterations per workload. Exact HTML bytes verified before timing: 46-byte punctuation-containing escaped paragraph, 2,999-byte 100-row list, 57-byte direct async component with pre-resolved Promise. Includes creation and string rendering, excludes imports, compiler, HTTP, network, actual timers and streaming.

| Renderer | Median text ops/s | List ops/s | Direct async ops/s |
| --- | ---: | ---: | ---: |
| Lume | 1,315,265 | 20,197 | 555,188 |
| Kita | 2,209,906 | 43,429 | 1,567,124 |
| JAR | 1,433,144 | 23,978 | 837,795 |
| Hono | 812,247 | 22,306 | 390,413 |
| Preact | 1,227,277 | 26,817 | Not comparable |
| React | 276,688 | 22,088 | Not comparable |

Independent rerun medians (rounded); CVs 10.1–16.4% text, 2.8–12.9% list, 4.1–10.7% async; first text run had 25.2–30.8% CV. Preact direct async fixture returned mismatched HTML; React static API is not an equivalent async API, so these cells are excluded, not proof either lacks async/Suspense. Kita used explicit safe:true for text. The vision’s 2× target refers to a different benchmark. On this run Kita delivered about 2.15× Lume’s throughput on the 100-row list and 2.82× on direct async. Profile representative applications before optimizing.

**Historical summary only.** The original dynamic raw file was lost. Use the [fresh run with samples](proof/bench/README.md#dynamic-attribute-and-text) for independently checkable measurements. Separate dynamic 100-row list with title/text containing ampersands, quotes, angles and literal entity spellings. Restricted one-pass entity decoder plus exact expected tag shape verified logical values, not a full HTML parser or general security test; different output bytes (~16–19 KB). Kita title escaping and safe children included in timed path. Three warmups, 12 rotated rounds, 1,200 renders each.

| Renderer | Median ops/s | CV |
| --- | ---: | ---: |
| Lume | 4,672 | 10.8% |
| Kita | 6,262 | 14.3% |
| JAR | 5,484 | 12.5% |
| Hono | 4,592 | 15.2% |
| Preact | 5,575 | 15.0% |
| React | 4,503 | 15.6% |

Small differences within noise. These measurements do not predict real app request throughput, browser response time, streaming latency or production memory.

### Footprint (separate measures)

Installed bytes exclude nested node_modules; server bundle is an esbuild 0.28.2 minified production CJS one-render-entry of the same escaped paragraph, Node24 target. Not registry tarball compressed downloads, browser JS or whole app sizes.

| Renderer | Installed file bytes | Server bundle raw | gzip | Brotli |
| --- | ---: | ---: | ---: | ---: |
| Lume | 120,305 | 5,170 | 2,212 | 2,007 |
| Kita | 317,012 | 7,586 | 2,835 | 2,551 |
| JAR | 158,607 | 5,450 | 2,263 | 2,055 |
| Hono | 717,942 | 12,803 | 5,560 | 5,037 |
| Preact + SSR | 1,818,965 | 20,382 | 8,523 | 7,790 |
| React + DOM | 8,246,295 | 234,801 | 70,393 | 39,858 |

Additional distinct package bytes: Kita csstype 1,346,277; React scheduler 82,659. Memory numbers from subprocess max RSS/post-GC heap were recorded, include Node/modules and don't predict app capacity. An exploratory Nano JSX 0.2.1 check (no surviving raw artifact) excluded it from the automatic-runtime comparison because installed jsx-runtime export targeted nonexistent file; classic renderSSR/h produced escaped output but changed globalThis.document and direct async fixture returned an empty string. Specific entry-point observation, not general bug/absence of all async APIs. Astro, Next, SvelteKit, Qwik, Fresh and Marko are not comparable pure renderer benchmarks.

**Verified proof:** the cart proof was restored and independently rerun after the temporary working-copy loss. [Runnable cart proof](proof/cart/README.md), [new actual browser results](proof/cart/result.json), [blob verification](proof/cart/source-blob-verification.json), and [recovery provenance](proof/cart/RECOVERY.md) are included. The two browsers passed eight checks each again, with matching packed/compiled hashes and payload totals. [Runnable benchmark proof, pinned manifests and raw results](proof/bench/README.md) are now included. The tables above report the original measurements. Only the second baseline run retains its original samples. [Original independent rerun](proof/bench/prior-rerun.json) was recovered intact; original first-run and dynamic/footprint raw files were lost, not manufactured. Reconstructed scripts were rerun once after the reset: [fresh baseline](proof/bench/fresh-bench.json), [fresh dynamic attributes](proof/bench/fresh-dynamic-attrs.json), [fresh package/entry footprint](proof/bench/fresh-footprint.json). Fresh median list ops/s: Lume 15,264, Kita 33,536, JAR 17,930, Hono 15,823, Preact 20,298, React 16,380. Fresh direct-async ops/s: Lume 419,135, Kita 1,083,866, JAR 616,302, Hono 283,890. The replacement host reported lower medians and matching entry sizes. Kita led these workloads on both hosts, while close rankings shifted (e.g. React and Hono on lists). Fresh dynamic attribute CV of 17–22% makes small differences inconclusive. Consult [EVOLUTION.md](../../design/EVOLUTION.md) only for original milestones, not these new fixture results.

## 6. Pain points mapped to the Lume philosophy

| Pain | Evidence | Decision |
| --- | --- | --- |
| Integration/SSR-client complexity | Astro integrations/serialization, State of JS survey, Hono Q&A | Existing host and explicit modules |
| Slow loading/unused client JS | Evil Martians migration, [Web Vitals](https://web.dev/articles/vitals) | No JS by default; measure optional asset load |
| XSS and cross-user leaks | Historical Hono [attributes](https://github.com/honojs/hono/security/advisories/GHSA-458j-xx4x-4375), [tags](https://github.com/honojs/hono/security/advisories/GHSA-69xw-7hcm-h432), [boundary](https://github.com/honojs/hono/security/advisories/GHSA-9r54-q6cx-xmh5), [context](https://github.com/honojs/hono/security/advisories/GHSA-hvrm-45r6-mjfj), [memo](https://github.com/honojs/hono/security/advisories/GHSA-f23p-vx2j-j53r) | Explicit trust, source-level regressions, no ambient context/memo |
| Type gaps | Common permissive attr interface vs richer peer types | Type-only optional stricter intrinsic types |
| Slow readers and app disconnect | Hono source, JAR docs | Maintain demand-aware output and explicit cancellation; don't overclaim total memory |
| Desire for cohesive tooling | Backend survey and company case | Tested integration and metadata/layout recipes rather than global head hoisting/routing |
| Error recovery/telemetry | React/Hono callbacks, status after shell | Consider narrow optional request-local error callback; no logging dependency |

Historical advisories demonstrate classes of architecture failure, not a claim that latest competitors remain vulnerable.

## 7. Prerelease-only roadmap and gates

Work through one decision at a time. These are proposed checkpoints below 1.0, with no version change, tag or publication authorized. The [historical registry entry](../../design/EVOLUTION.md#alpha9-decision) is unrelated to this prerelease line. Use the pinned local tarball throughout.

| Priority | Slice | Exit criteria |
| --- | --- | --- |
| 0.1.0-alpha.10 proposal | Write the two-path adoption guide using the existing [inventory](../../../examples/inventory/README.md) and [cart](proof/cart/README.md). Run the cart comparison below. | Time a fresh consumer from local install to a working page against the vision’s ten-minute goal, excluding initial tool downloads. Preserve the static zero-script path and all 16 cart checks. Record the winning path by use case. No runtime or API change. |
| 0.1.0-alpha.11 proposal | Try an opt-in declaration fixture for links, buttons and inputs, isolated from the default JSX namespace. | See the type checks below. Keep the current types if stricter authoring needs a global patch, runtime code or provider changes. |
| 0.1.0-alpha.12 conditional | Repeat the useful cart paths on a read-only inventory filter with a native GET form. Test visibility loading only if the panel starts off screen. | Compare request counts across three filter changes and verify correct navigation after reload. Advance only if two distinct workflows benefit from the same lifecycle code. |
| 0.2.0-alpha.1 conditional | Prototype a separately imported helper only for the repeated behavior. | Both examples must remove duplicate application logic, retain all behavior checks and add zero bytes to the static path and unchanged core entry. Report total client bytes including the helper. Keep the recipes if the helper adds another ownership model. |
| Defer | Long async iterables/cursors; edge-host validation, XML/metadata helpers | A real unmet use case and comparative measured benefit, not feature copying |
| Reject core | Routing, auth/data/session/image layers, VDOM, hooks/signals, global memo/context, custom syntax/compiler/bundler, generalized hydration/resumability or client navigation | Different product; delegate to established host/runtime. |

### Next experiment — which cart path earns its cost?

1. **Hold the user task fixed.** Copy the [cart proof](proof/cart/README.md) to a temporary consumer. Keep the same initial disclosure, CSS, records, full-page fallback, delayed response and stable controls. Use an initial neutral link for unknown contents. On the first native opening of a closed disclosure, request the cart once. Count the trigger script too. Compare against the existing eager demo separately.
2. **Start with the cheapest alternatives.** Use one server template and a same-origin HTML response with native fetch, then the same endpoint with pinned htmx and `hx-sync="this:replace"` on a shared request owner. Compare JSON with native DOM text nodes, Lume and JAR 4.0.1. Reuse the same request and lifecycle code across JSON renderers. On a Hono 5.0.5 host compare its server fragment and a separately mounted Hono DOM region. Charge each route for actual assets, reporting both a clean page and incremental bytes when htmx or Hono DOM is already loaded. Stop before a second fixture if the simpler path meets the need.
3. **Require equivalent behavior first.** Run Chromium and Firefox with script disabled, blocked module, success, 503/retry, invalid response, reversed completion and removal during a request. Delay request one until request two has committed, then release it with cancellation suppressed. Assert no stale write. Separately observe signal abortion and server disconnect, recording them independently. Require zero cart data requests before opening, one per intended refresh on the successful path, no post-disposal updates, no CSP violations in the allowed configuration and no lost keyboard focus. If a link inside the region has focus, defer replacement until focus leaves or retain that node. Keep status and recovery controls outside it.
4. **Compare whole workflows.** Record host, browser, package locks and device/network profile. Keep server delays fixed. Define cold as an empty cache and warm as a repeat visit with identical cacheable versioned asset headers across variants. The original no-store fixture cannot measure asset reuse. Rotate variants for at least 20 cold and 20 warm interactions per browser and profile. Save raw durations from opening to visible current content, median and p95, decoded and Brotli bytes for HTML, scripts, JSON and fragments, request waterfall, hand-written application lines and templates touched for a label change. Compare equivalent production builds. Report native ESM separately. Treat overlapping or unstable results as inconclusive.
5. **Decide.** Prefer the fragment when it avoids a renderer download and meets the same interaction goal. Prefer shared JSX when an existing JSON API avoids a new endpoint or a local update removes a request and one markup change covers both paths. If JAR or the existing Hono stack does as well with equal or less integration work, document that choice and stop helper development. Where out-of-order delivery matters, test a fast second panel behind a held first one with both data requests started together. Report first useful panel time, slow-reader behavior and script costs separately from cart results.

### Implementation boundaries for future work

- **One owner per live region.** The host controls auth, response type, same-origin redirects, caching and lifecycle. Use two synthetic sessions to check that personalized responses are private/no-store and never cross users. Require an unauthorized request to fail without returning a cart. Use fixed templates and validated data. Restrict fragment insertion to trusted server markup, disable unnecessary htmx script/eval features, and test enforced Trusted Types separately. If insertion is blocked, retain native navigation. Never let a stream swap, htmx and a DOM runtime write to the same nodes. Dispose listeners and abort owned work on removal.
- **Keep trust explicit.** Follow the [security contract](../../../SECURITY.md) and [stream policy](../../api-reference.md#stream-policy). Plain strings at roots, including returned or awaited results, renderArray callback output and document slots are trusted HTML. Place data inside an element or Fragment. Use serializeState only for public JSON. Use resolved rendering for no-script pages and restricted marker positions. Progressive swaps require a valid live container and CSP permission with a fresh nonce under nonce-based policies. Await buffered output before committing status when a failure must change it. Forward disconnects to the renderer and to application work separately. Defer a new root API or error callback until a fixture shows where these contracts fall short.
- **Prove compatibility.** Run `node --unhandled-rejections=strict --test` on Node 18/20/22/24 and the [packed and portability checks](../../portability.md#reproduce-the-checks) on the applicable runtimes. The cart tools use Node 24. For stricter declarations, compile positive link href, input checked, custom element, data/ARIA and extension cases plus negative button href and wrong value types with `@ts-expect-error`. Cover automatic, development and classic JSX with NodeNext and Bundler. Keep all 48 existing [provider coexistence checks](../../../scripts/check-jsx-coexistence.mjs) green and compare packed runtime bytes. Type checks cannot validate URL policy.

## Source and artifact discipline

Use primary documentation, pinned source and package manifests, official survey data, adopter-authored reports and synthetic reproductions. Keep public research free of personal/employer data. Preserve actual raw artifacts and scripts, including versions, exact source and limitations. This work changes only research documentation and how the unchanged cart harness is stored. No release, deployment or version change is part of it.
