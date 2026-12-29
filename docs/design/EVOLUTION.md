# Standalone SSR direction

## What should work

A backend developer has a request handler and a list of records. They want to
reuse one typed row component for a partial and a full page. Adding an async
lookup to one cell should preserve escaping, row order and the caller's choice
of HTML string or Fetch Response. The page should work with JavaScript off.
Plain ESM with `h` must run directly. JSX and TSX are alternate syntax and
need a transform.

Keep eager HTML composition, explicit trust, no runtime or peer dependencies
and no browser code on the default path. Measure success with that consumer,
including its failure cases. The paired-client goals in [Vision](VISION.md)
are optional integrations. This supersedes the old adoption goals and any
stable release plans in historical design notes. No router, data framework,
VDOM, hydration protocol, client state package or proprietary compiler.

## Starting point verified 2026-12-23

The only working line is `evolution/standalone-ssr`, starting at main
`f21c1e9c78f56a40b7be3fa3aba61c9f83633a10`. Compare trees with
`git rev-parse <ref>^{tree}` and `git diff --name-status <old> f21c1e9`.

| Remote branch | Tip at review | Difference from main |
| --- | --- | --- |
| next-changes | f55294b0784a5d3fae8b55fe0c6e41ba79990ff4 | All 62 blobs match, tree 3255d8ebe53d6681a778e400f14169d39f880858 |
| claude/lume-ssr-review-xcapiq | dddcc4081f3a0def12bac56e0c2042841c409725 | 55 match, earlier formatting in AGENTS, CONTRIBUTING, SECURITY and VISION. Main adds CLAUDE, docs/ARCHITECTURE and the PR template |

Both diverged after 9c29170 (peer dependency removed). Neither has unique
runtime work to merge. The old branch warning in CLAUDE is stale. The first
render functions (43f83c3, ac4cad8, c652e64) predate the test suite.
5c7492b added validation, state, automatic JSX and types. 428ca1d added
streaming and warnings. dc78a09 added plugins and Response. 80dc7de optimized
the hot path and enabled escaping for the Kita comparison.

Tag v1.0.0 points to a18c122 on a different line. `npm view lume-ssr versions
dist-tags --json` returned 0.0.0 and 1.0.0 (latest). Main's version field
does not identify the registry contents. Only **0.x prereleases** here, starting
with the unused 0.1.0-alpha.1 after verification. Keep package and lock in
sync, write a changelog per reviewed milestone. No publishing or tagging.
The sole workflow tests main pushes and PRs, so verify locally on this branch.

### Baseline from the checkout

- 92/92 tests on each of Node 18.20.8, 20.20.2, 22.24.0 and 24.22.3.
  Example build, three legacy async checks and TypeScript 5.9.3 strict
  declarations passed on Node 24.
- Installed a local `npm pack` tarball into an empty directory. Quoted style
  keys and a coerced array state ID both emitted an extra inert `data-note`
  attribute. Top-level function state failed reading `replace` on undefined.
  A Promise resolving to an array of Promises under `h`, an async list
  callback and a promised body each emitted `[object Promise]`.
- Root strings passed through `renderToString` and `htmlResponse`, while
  element children escaped. See trust decisions below.
- Linux x64, Node 24.22.3, `npm ci --prefix bench`, three fresh
  `NODE_ENV=production node bench/index.js` processes, 200 warmups and 1,000
  measured pages each. Lume rendered 17,757 bytes at 5,194 / 3,828 / 4,943
  pages/s. Medians for the same synchronous 100-row workload were Kita 7,104,
  Lume 4,943, Preact 3,480, React 3,234 and Hono 2,440. Shared CPU noise is
  large. Output encodings differ, byte counts alone do not prove equivalence.
  This measures neither streaming latency nor application performance.

## Alternatives checked 2026-12-23

- [Preact](https://preactjs.com/guide/v10/server-side-rendering/) separates
  synchronous and asynchronous string APIs. [React](https://react.dev/reference/react-dom/server/renderToString)
  returns fallbacks when a subtree suspends. Its [Web Stream API](https://react.dev/reference/react-dom/server/renderToReadableStream)
  offers nonce and abort options. Keep one awaitable string API and require
  explicit opt-in for script-assisted progressive output.
- [Hono JSX](https://hono.dev/docs/guides/jsx) already supports async
  components and streaming. The useful distinction here is a standalone ESM
  renderer that can reuse the same eager values in a file generator and an
  existing server, including a synchronous fast path.
- [Kita](https://github.com/kitajs/html) also builds strings directly.
  The locked 4.2.13 README calls for explicit `safe` on untrusted content.
  Keep automatic child escaping and enable `safe` for equivalent data in
  the comparison. No speed target justifies relaxing escaping.
- [OWASP's context guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)
  separates quoted HTML encoding from CSS, URL and script policy. Valid names
  alone cannot make arbitrary props safe.

## Decision log · 2026-12-23

1. **Keep trusted output boundaries explicit in docs.** Root HTML strings
   (including components, arrays and streams), list callback markup and
   document slots are already serialized HTML. Globally escaping them would
   corrupt previously rendered output, break scripts/test-async.jsx and
   contradict test/render.test.js and SECURITY. Keep that behavior across
   promises. Use element or Fragment children for data, including Suspense
   error replacements typed as Child. Returning markup as plain error text
   will require switching to an element. Never infer trust from HTML syntax.
2. **Fix quoted attribute contexts at their source.** Encode style names as
   well as values, stringify state IDs before escaping, and reject missing
   JSON with a useful TypeError. A CSS allowlist would drop legitimate
   extensions while failing to validate values. Preserve undefined as null
   and native JSON errors. Cover in test/attributes.test.js and test/render.test.js.
3. **Resolve recursively at the existing composition points.** Eager
   flattening cannot see a future array. Re-enter child formatting after
   resolution, observe siblings promptly, preserve order, propagate errors.
   Keep decision 3 in DESIGN_DECISIONS. Extend previously unsupported async
   helper inputs with overloads, retaining sync results. Avoid a second async
   renderer or blanket async functions. Test JSX, helpers, plugins and streams.
4. **Defer expansion of streaming and plugins.** The inline swap scripts
   bypass element hooks and strict CSP can block them. The div marker is
   invalid e.g. [inside tbody](https://html.spec.whatwg.org/multipage/tables.html#the-tbody-element).
   Global plugins suit static transforms only. A mutable global nonce or
   request context can leak across requests. Use props and fully resolved
   HTML now. Preserve the synchronous registration window from decision 7.

## Ranked work and acceptance criteria

1. Serialization and async composition as above. Run the four Node suites,
   examples, strict types and clean tarball JS and TSX consumers without
   lume-js. Check exact output, including rejection, nested arrays and
   script-free Response. Repeat production benchmarks, investigate slowdowns
   with paired runs. Record independent review and fixes before versioning.
2. Stream lifecycle first. Reproduce early boundary rejection behind a slow
   shell, cancellation before/after shell, nested and concurrent renders with
   controlled promises. Require zero unhandled rejections, late enqueues or
   request cross-talk. Verify fallback behavior, CSP and marker placement in
   a browser before promising more contexts. Prefer a buffered path where
   progressive output is unsuitable. Assess backpressure separately from
   cancellation of application work.
3. Validate portability with the same packed fixtures on a non-Node runtime.
   Check type ergonomics and HTML parsing cases against real consumer needs.
   Add scoped extensions only for a demonstrated case props cannot solve.

## First implementation and checks · 2026-12-23

Checkpoint a6434d3 records the plan. Renderer commit 1009e0f addresses
items 1–3 in the decision log. Twelve of the first thirteen new tests failed
on the base. The passing case pins the historical root/child distinction.
Two additional tests exposed unhandled rejections from a suspended child
behind a pending shell and from invalid async fallbacks. Observing boundary
results immediately fixes those failures without changing the wire format
or running user error handlers early. This narrow part of lifecycle work
moved forward because nested rejections now propagate to the boundary.

- Promise-like values are assimilated across realms. Lists start callbacks
  once in order and join concurrently. Empty lists remain synchronous, so
  an async callback alone cannot guarantee a Promise return type.
- The old structural SafeString declaration matched arbitrary objects with
  toString, including promises. A private field reflecting the existing
  runtime value distinguishes trusted markup in overloads. Manually forged
  lookalikes no longer type-check. The TSX fixture checks negative cases.
- Keep plugin registration global and unchanged. Reject non-string plugin
  tag replacements before validation to avoid inconsistent coercion.
- 109/109 passed on each baseline Node version, strict declarations, legacy
  async script and all example builds passed. Run
  `node scripts/check-package.mjs /absolute/path/to/tsc` with TypeScript
  5.9.3 to install the local tarball offline in a fresh project and run
  plain ESM, production TSX and development TSX. Its only installed package
  was lume-ssr. Run `node examples/standalone.mjs` to see the inventory page.
- Same three-process benchmark as above with equivalent output now checked.
  Lume 4,571 / 3,579 / 4,481 pages/s (17,757 bytes). Other medians were
  Kita 6,759, Preact 2,609, React 2,510 and Hono 2,872. The apparent decline
  warranted an alternating ten-pair check on the same workload, 500 warmups
  and 4,000 measured pages per sample. Medians were 4,650 before and 4,769
  after. No consistent direction across runs. See [commands](../../bench/README.md).

## Independent review and handoff · 2026-12-23

One independent review of f21c1e9..e2cf7bc tested an offline package
consumer on all four Node versions. The review preceded the metadata change.
The following findings were reproduced locally before the fixes.

- **9962b0f** corrects an interaction between the new SafeString declaration
  and JSX. Annotating a component as `Component` failed TS2786. PromiseLike
  children failed TS2322 and awaiting Child hit TS1062. Keep the nominal
  marker, express JSX as the real component result and put recursion through
  child arrays. The package fixture covers annotated and inferred components
  in both transforms.
- **9962b0f** also observes unused fallback promises and eager siblings
  skipped after a synchronous root error. Otherwise even a caught render
  could leave an unhandled rejection. Preserve the original error and avoid
  invoking skipped components. See test/render.test.js and test/stream.test.js.
- **0cea03f** fixes a nested ordering failure. A child chunk arrived before
  its marker and the swap discarded it. A Chromium check reproduced the
  stuck fallback. Retain the inert template and retry numeric markers
  exposed on parent insertion. This costs extra inline bytes only on the
  progressive path. If an ancestor fails, a template can remain unused.
  Reserve the marker names and use a single progressive stream per document.
  Run `node scripts/check-stream.mjs /path/to/playwright-core/index.mjs /path/to/chromium`.
  Both completion orders passed with Playwright Core 1.56.1 and Chromium
  156.0.8078.79. The test parses concatenated chunks in wire order. It
  does not simulate network timing or validate other browsers.

### Verified milestone · 0.1.0-alpha.1

The registry still listed only 0.0.0 and 1.0.0 before versioning. This
checkpoint begins the standalone 0.x line because a complete package consumer
now covers the inventory use case. It has lower semver precedence than the
historical release. Install a local tarball for this work.

- A second paired run after review gave 4,700 vs 4,408.5 pages/s. Investigation
  found a redundant flattening pass on every element. **bab2de1** limits
  flattening to components and plugins, verified in test/plugins.test.js.
  The final ten-pair run gave 4,266.5 vs 4,694.5 pages/s (seven of ten
  pairs faster). A separate five-renderer run measured Lume at 3,483 pages/s
  with all equivalent-output checks passing. The spread precludes a speed
  claim. Keep the simpler single traversal and remeasure on dedicated hardware
  before deciding on additional optimizations.
- Final `node --test` on Node 18.20.8, 20.20.2, 22.24.0 and 24.22.3 passed
  **112/112 each**, no skips. The baseline was 92. On Node 24,
  `tsc --noEmit --strict types/*.d.ts`, `npm run build:examples`,
  `node_modules/.bin/tsx scripts/test-async.jsx` and the package check above
  passed. The browser check passed again on the final implementation.
- npm 11.19.1 produced a 16-file tarball (13,423 bytes packed, 41,144
  unpacked). A separate offline install imported all six public export paths
  on Node 24. Only lume-ssr installed. The reviewer's cross-realm Promise and
  rejection probes on this tarball passed on all four versions with zero
  unhandled rejections. No Deno, Bun or edge runtime was exercised.

## Stream lifecycle milestone · 2026-12-23

Started at verified remote `ae927ef1d97a59555fbb9b94051a2372eda76582`.
Its 112 tests passed on Node 24. All six new cases in **c09cd98** failed
against that source. They counted controller calls even when the stream
would reject the write. The source wrote after cancel, ran abandoned error
handlers, queued all 65 chunks without reads, let a nested buffered function
register in the outer stream and sent a child whose parent had failed.

### Decisions and tradeoffs

1. **Demand controls output.** The previous async start callback wrote
   through backpressure. The [Streams pull algorithm](https://streams.spec.whatwg.org/#readable-stream-default-controller-should-call-pull)
   permits a pull for a pending read at a zero high water mark. **78eed04**
   records demand in pull and satisfies it with at most one UTF-8 chunk.
   No polling or Promise.race loop over pending tasks. A positive high water
   mark would prefetch replacements and run error handlers before the next
   read. A simple desiredSize check at zero would miss actual read requests.
   Recovery and logging now wait for demand. Consume or cancel the body.
2. **Keep eager evaluation.** Collect results once, in settlement order for
   active siblings. Observe rejection immediately, including behind a blocked
   shell. Each activation subscribes once. If a recovery returns a promise,
   keep the read available to ready siblings. Serializing recoveries would let
   one unresolved handler stall the rest. One read started 100 of 100 ready
   async recoveries in a probe. Bound application concurrency separately.
   Ready strings and dormant registrations, even unused ones, can remain
   until termination. Output size and application memory have no fixed cap.
   Switching to lazy components would change the composition model.
3. **Separate consumer cancellation from request abort.** Follow the
   [underlying source contract](https://streams.spec.whatwg.org/#underlying-source-api)
   and [DOM signal reason](https://dom.spec.whatwg.org/#interface-abortsignal).
   Reader or unlocked body cancellation closes quietly. Abort errors reads
   with the supplied reason, including null. An already aborted request
   skips calling the function. A new optional third options argument and
   htmlResponse init.signal keep request control out of user props. Passing
   the same signal to application work remains explicit. Fetch accepts a
   [stream body](https://fetch.spec.whatwg.org/#concept-bodyinit-extract).
   If Response construction throws, cancel that unused stream. Releasing a
   lock alone can leave a pull outstanding. A server must forward disconnects.
4. **One terminal cleanup path.** On cancel, abort, failure or completion,
   detach subscriptions, release results and remove the signal listener.
   Preserve synchronous component throws and reject the stream for root
   rejection or failed recovery. An unhandled boundary failure still logs
   and leaves the visible fallback. A new HTTP status after flush is impossible.
5. **Gate nested swaps on emitted markers.** A completed child previously
   traveled before its marker and could go unused or keep the stream open
   forever after parent failure. Track the exact reserved marker in emitted
   strings. A hidden descendant never becomes active. Retire descendants
   when replacing a live fallback. This changes nested wire order and removes
   the browser retry loop. The previous browser test explicitly waited for
   the child chunk before releasing the parent. Release application tasks
   independently. Scanning serialized output costs a pass on progressive
   output but preserves eager strings without a tree or a second renderer.
   This private wire convention relies on literal string matching. Keep each marker
   intact, unique and in a valid context. Reserve its names in trusted markup.
6. **Isolate synchronous registration.** Reuse the existing stack discipline,
   clearing it around a nested buffered function and reentrant pulls. No
   request locals, global plugin mutation or Node async context. Props and
   closures carry request data. An already evaluated JSX value can register
   before the buffered call. Pass a function to own that evaluation.

### Independent review

One Astra High reviewer challenged **78eed04** in a separate scratch copy.
Both issues below reproduced on the working copy. **d5457b5** fixes them.

- Reading A synchronously inside B let A's onError register a new marker
  on B. B started at 1 and A's replacement was a stuck fallback. Clear the
  registration window for pull even though ordinary promise reactions run
  after the synchronous stack. See the reentrant read in test/stream.test.js.
- Never-settling application promises retained signals and handler captures
  after cancellation through inline mapping closures. Use module-level
  mappers and detachable subscriptions. The optional V8 probe in
  scripts/check-retention.mjs kept the application promise rooted. After ten
  forced collections the original retained the root signal, recovery signal
  and handler data. The fix released all three on all four Node versions.
  GC observations are diagnostics, not a guarantee about collection timing.
- The review also identified quadratic storage of fallback descendants.
  Repeatedly wrap a pending boundary in a new fallback 800 times, then read
  the shell before consuming its ready outer replacement. Node 24 heap growth after
  forced GC fell from about 3,916 to 873 KiB on this machine. Record direct
  children by matching offsets against generated fallback lengths in a
  single scan, then retire them iteratively. A regression test checks that a
  neighboring boundary still completes, including a non-BMP character.

### Verified milestone · 0.1.0-alpha.2

The lifecycle and isolation contract is the reason for this increment.
The registry still listed only 0.0.0 and 1.0.0 before versioning. Keep this
prerelease unpublished and untagged. Acceptance requires all of the following.

- `node --unhandled-rejections=strict --test` passed **128/128 each**, no
  skips, on 18.20.8, 20.20.2, 22.24.0 and 24.22.3. Require no late writes,
  abandoned recovery, logs or unhandled rejections on the controlled
  cancellation paths. Check nested, concurrent and reentrant renders,
  active sibling ordering, failed ancestors and listener cleanup.
- [Slow-reader probe](../../bench/README.md#slow-reader) on the baseline
  attempted 257 writes totaling 16,811,477 bytes before any read. With
  **8fd3523** the four engines all recorded zero writes before demand,
  1 (15,733 bytes) after the shell and 9 (540,557 bytes) after eight more
  reads. This counts source writes. Clients and intermediaries can buffer.
- Run `node scripts/check-stream.mjs /path/to/playwright-core/index.mjs /path/to/chromium`.
  Playwright Core 1.56.1 and Chromium 156.0.8078.79 parsed a loopback HTTP
  response while tasks were pending. Saw live fallbacks, correct swaps in
  both completion orders, parent recovery without waiting for an unreachable
  child and a page disconnect forwarded to reader.cancel(). No proxy, other
  browser or non-Node server runtime was tested.
- The same check reproduced visible fallback with two inert templates under
  disabled scripts or [CSP](https://www.w3.org/TR/CSP3/#directive-script-src)
  script-src 'none'. With a div inside tbody, HTML
  [foster parenting](https://html.spec.whatwg.org/multipage/parsing.html#foster-parent)
  moved the marker before the table and the final row appeared outside it.
  These are characterized limitations. Use fully resolved output today.
- On Node 24, strict declarations with TypeScript 5.9.3, legacy async checks,
  example build and standalone example passed. Run
  `node scripts/check-package.mjs /path/to/tsc /path/to/node18 /path/to/node20 /path/to/node22`
  on Node 24. The offline consumer installed only lume-ssr. All six exports,
  cancellation, escaping, signal propagation and isolation passed on each
  engine. Strict production and development TSX ran on Node 24. The tarball
  contained 17 files, 14,861 bytes packed and 45,973 unpacked.
- Preserve immediate SafeString rendering and equivalent 17,757-byte
  benchmark output. **9c634ed** passes arguments directly to the scoped
  evaluator. The earlier closure forced V8 to allocate a function context
  even for a SafeString. Check with Node 24 `--print-bytecode
  --print-bytecode-filter=renderToString`. Five million repeated calls on a
  prebuilt element warmed to roughly 3–6 ns per call in separate processes
  for both the baseline and final code, down from 11–14 ns for the closure.
- The final five-renderer production check passed at 6,650 Lume pages/s.
  Ten paired samples against ae927ef measured 6,732 vs 6,038.5 median
  pages/s. With versions reversed, baseline vs final was 6,418.5 vs 6,085.5.
  Investigated with the same bench/index.js page, 5,000 interleaved warmups,
  50 alternating pairs of 500 pages, summing wall and process.cpuUsage time.
  Baseline vs final was 6,374 vs 6,903 pages/s (CPU 6,343 vs 6,823).
  Reversing import and warmup order yielded 6,678 vs 6,169 (CPU 6,596 vs
  6,151). The direction flipped with order. The page builder and element
  hot path are unchanged. These results leave some uncertainty about
  throughput on dedicated hardware. No speed claim.

### Resume here

Fetch the existing `evolution/standalone-ssr` head, verify its SHA, history
and clean status. Keep all work on this branch. No PRs, tags, publication or
deployment. Recheck the registry before another 0.x prerelease. Require a
verified consumer milestone for each increment.

1. **Make the inventory page reliable under real HTML and script policies.**
   Start with the HTTP fixtures in scripts/check-stream.mjs and the packed
   inventory example. Compare the current buffered function path against
   progressive output in ordinary flow and tbody, tr, select and SVG. Exercise
   disabled JS, strict CSP, duplicate or colliding markers and a failed parent.
   Inspect live and final DOM, visible data and leftover templates. Confirm
   that a user can stream the rest of a page while buffering a restricted
   subtree. Document when to choose each path. Only consider an alternative
   marker or a request-scoped nonce if the consumer demonstrates a gap.
   Test correct and wrong nonces on every generated script in concurrent
   requests if proposing nonce support. Never use global request state.
2. **Definition of done.** The supported paths put escaped inventory rows in
   the correct parent and order, resolve without stuck fallbacks or stray
   templates and require no scripts on the default path. Explicitly direct
   unsupported cases to a tested buffered recipe. Keep the four Node suites,
   retention and pressure probes, live browser cases, clean tarball ESM and
   TSX, strict declarations, examples, benchmark parity and independent review
   green. Record evidence and any compatibility change here and in CHANGELOG.
3. **Then test runtime portability.** Run the packed consumer on a non-Node
   runtime including body cancellation, abort reasons and error recovery
   under a slow reader. Keep runtime dependencies at zero.

## Progressive policy checkpoint · 2026-12-23 (not a new version yet)

Based on the saved live-browser fixture commit
`2a409c9014729cbf28e310bc47540ca8e453c5c6`. The working branch still
declares **0.1.0-alpha.2** until independent review accepts this checkpoint.
No publication or tag. Baseline 128/128 on Node 24.24.0; Chromium reproduced
the saved direct-context parser misplacements, marker collision, duplicated
boundary and escaped buffered string.

### Decisions and evidence

1. **Expose an explicit, script-free buffered policy.** Pass
   `progressive: false` on `renderToStream` or `htmlResponse` with a
   component function. It evaluates with registration disabled and uses
   the same demand-driven output/cancellation path as a root promise.
   This is preferable to a second renderer or guessing a parent's HTML
   context in the eager string model. With a buffered boundary, an
   unrecovered rejection rejects the body; a recovery renders escaped
   children. It does not strip user-authored scripts. Await before building
   the Response if status depends on rendering success.
2. **Keep out-of-order swaps for ordinary flow content.** Do not pretend
   a generic div or a context-free replacement template can be rendered
   directly inside tbody, tr, select or SVG. The two engines moved table
   and SVG content outside its intended parent; both happened to resolve
   select in these builds. That does not establish portable select support.
   The live fixture verifies escaped names, order, parent and SVG namespace
   under CSP script-src 'none' and disabled JavaScript with buffering.
   A page can still stream its heading and fallback: wrap the whole
   restricted subtree in an outer valid-flow Suspense with
   `Promise.resolve(renderToString(() => subtree())).then(raw)`. The
   conversion only trusts rendered HTML, not user input. Both browser
   engines resolve every nested inventory row with no extra marker,
   stale fallback or template. No new composition API or context-specific
   marker syntax needed for this supported consumer.
3. **Support an optional, per-render CSP nonce.** The
   [CSP inline check](https://www.w3.org/TR/CSP3/#directive-script-src)
   permits nonce-matched scripts, but does not authorize them under
   script-src 'none'. A fresh unpredictable server nonce must be supplied
   by the caller together with matching response headers. All generated
   scripts get the same attribute-escaped nonce; no automatic CSP policy,
   nonce generation or global request state. The real HTTP fixture runs
   two requests concurrently with different valid nonces plus a third
   wrong-nonce request under default-src 'none'; style-src 'none'; script-src
   'nonce-…'. Every generated script's nonce is checked. Valid requests
   swap correctly and clean up templates; the wrong nonce leaves both
   documented fallbacks and inert templates. A separate inert quote test
   checks that the value cannot become an extra attribute. Use buffering
   when JavaScript is unavailable. A nonce does not authorize inline styles.
4. **Fail safely around reserved markers instead of replacing arbitrary
   markup.** Scope each swap to the script's immediately preceding matching
   chunk template ([HTML currentScript](https://html.spec.whatwg.org/multipage/dom.html#dom-document-currentscript))
   and a unique matching div destination. An unrelated aside and an
   unrelated pre-existing template with deliberately colliding IDs stay
   untouched. When two divs share a reserved destination id, leave them
   unchanged and remove the generated chunk rather than guess. The initial
   stricter client selector used the generated style value; Firefox removes
   that value under style-src 'none', while Chromium keeps it. Requiring it
   prevented valid nonce swaps. Use only the unique reserved div id in the
   DOM, while detecting repeated exact server-emitted markers across shell
   and replacements and rejecting the body before emitting that chunk.
   This is defensive behavior, not supported collision markup or a security
   boundary. Reserve these attributes and the swap function; use each
   rendered boundary once, unmodified, and one progressive stream per
   document. Raw markup is still explicitly trusted.
5. **Keep the existing API direction.** Both policy fields are optional
   and typed; prior call signatures and normal rendering remain unchanged.
   The extra marker identity set exists only for progressive rendering
   and clears on terminal cleanup. No runtime dependencies or new
   client runtime; only the already opt-in swap script changed.

### Tests completed on this checkpoint

- `node --unhandled-rejections=strict --test`: **136/136** on each
  Node 18.20.8, 20.20.2, 22.24.0 and 24.24.0. The eight new cases cover
  buffered output and error recovery, abort/cancel, policy validation,
  concurrent nonce encoding, duplicate shell and replacement markers, and
  mixed async composition. All previous tests still pass.
- `node --expose-gc scripts/check-retention.mjs` verified released
  references on all four engines. `node bench/stream.mjs` on each measured
  zero writes before demand, one (15,796 bytes) after shell, nine (540,620
  bytes) after eight more reads. This is source write instrumentation,
  not total application memory. The larger shell is the revised swap script.
- `scripts/check-package.mjs` with TypeScript 5.9.3 and all four Node paths
  passed: isolated offline local tarball, only lume-ssr installed, six
  export paths, ESM and strict production/development TSX, buffered response,
  nonce, cancellation and isolation. Strict declarations also pass.
- `scripts/check-stream.mjs`: live HTTP Chromium 158.0.8127.0 (pinned
  scratch Chromium 158.0.1 binary) and Playwright Firefox 153.0. Both passed
  all 16 fixture scenarios: marker/chunk isolation, ambiguous reserved
  destination, mixed and direct inventory, buffered CSP and disabled JS,
  nonce attribute encoding and three concurrent policy cases, nested orders,
  failure, disconnect and nested CSP/disabled restrictions. Direct context
  and blocked-script fixtures characterize unsupported behavior, not successful
  swaps. The browsers and test tooling were isolated in scratch; no package
  dependency was added.
- Legacy async fixture and all seven example builds pass using
  `node --import tsx` (the environment blocks the CLI's optional IPC
  socket); standalone ESM prints escaped inventory HTML. Production
  `node bench/index.js` retained the equivalent 17,757-byte page-output
  assertion and measured Lume at 5,640 pages/s once. This noisy single run
  does not establish a performance claim. The element hot path is unchanged.

### Resume after this checkpoint

Independently review the actual diff and clean-package/browser fixtures.
Confirm both correct/wrong nonce cases, script-free default path, style
policy behavior, escaped nonce attribute, markup collision/duplicate handling,
and no regressions to cancellation/retention or slow-reader pressure. If
accepted, record review feedback, fix any issues and only then advance to the
next unused prerelease (verify registry, consistent package/lock/changelog);
do not publish or tag.

Then validate non-Node portability with the same packed consumer in Bun or
Deno and Fetch response cancellation, abort reason, slow reader, async
recovery and per-request isolation. Test real supported paths only. Consider
broader progressive HTML contexts later if a concrete consumer needs them
beyond the verified mixed/subtree recipe. No VDOM, router, build tool or
lume-js dependency.

## Independent review and alpha3 handoff

An independent, read-only reviewer checked the exact progressive policy
checkpoint `2cc0b519a50f7fd86f71cd39f1691e25116598f1`. They independently
ran all 136 tests on Node 18/20/22/24, a clean package consumer, and the 16
live HTTP scenarios in both Chromium and Firefox. Two additional contract
gaps were reproduced rather than new regressions in the checkpoint:

- **Buffered recovery is eager application work.** An unregistered
  Suspense `onError` can run before a read or after reader cancellation
  or abort, including a nested `renderToString` inside progressive output.
  The previous alpha.2 nested buffered path reproduced the same behavior.
  Only *registered progressive* recoveries are gated by output demand and
  abandoned on termination. Keep this distinction instead of creating
  global cancellation state or attempting to cancel caller-owned promises.
  The docs now tell callers to pass and check their own application signal.
  Six tests pin unread, cancelled and aborted streams for both root buffered
  and nested buffered recovery. In every case the ordinary promise recovery
  runs once, but the renderer writes nothing before demand or after stop.
- **Inert templates are not live destinations.** An authored
  `<template>` with a progressive Suspense keeps its fallback inside the
  inert fragment in both browsers. A buffered render resolves the intended
  template contents instead, preserving inertness and emitting no
  renderer-generated swaps. The new live HTTP comparison pins both
  outcomes. The supported contract is the ordinary live DOM in valid flow
  contexts; buffer inert template contents just as with restricted table,
  select and SVG positions. No parser or global marker machinery was added.

The feedback required documentation and test precision, not a change to
the rendering semantics verified by the reviewer. The version is advanced
to **0.1.0-alpha.3** in package and lock metadata; CHANGELOG records the
policy API, constraints and clarified recovery behavior. The public registry
was checked before the bump: only 0.0.0 and 1.0.0 were listed, with latest
1.0.0. This prerelease is not published or tagged.

### Verification after review feedback

- Final test suite: **142/142** on each Node 18.20.8, 20.20.2, 22.24.0
  and 24.24.0 with strict unhandled rejections; the retention probe and
  slow-reader probe passed on all four (zero writes before first read;
  one 15,796-byte shell write; nine writes totaling 540,620 bytes after
  eight more reads).
- Strict declarations, clean offline install of the alpha.3 tarball,
  all six exports, standalone ESM, production/development TSX and stream
  consumers on all four Node versions passed with TypeScript 5.9.3.
- **18 live HTTP fixture scenarios each** passed in Chromium 158.0.8127.0
  and Firefox 153.0, including the two inert-template cases. Correct nonce
  swaps, wrong nonce fallback, restricted-context buffering and mixed
  composition remain verified.
- Legacy async examples, all seven example builds via `node --import tsx`
  and standalone ESM passed. Production benchmark retained the equivalent
  17,757-byte output contract; one run measured Lume at 5,871 pages/s, not
  a statistically supported performance claim.

### Next milestone: non-Node portability

Start on the latest evolution branch. Reuse the alpha.3 tarball and
`scripts/consumer/stream.mjs` to verify at least one genuinely non-Node
runtime (Bun or Deno), including root rendering, progressive and buffered
consumption, Response headers, abort/cancel reasons, concurrent request
isolation, recovery and slow-reader demand. Reuse exact equivalent inputs,
not framework-specific mocks; record versions, environments, actual
limitations and any compatibility tradeoffs. Expand claims only after
measured platform evidence. Fix discrepancies with Web-standard primitives
and narrowly scoped tests, keep zero runtime dependencies and no lume-js
requirement. Review independently before another 0.x prerelease. Browser
support for direct restricted or inert positions remains intentionally
limited to the documented buffered alternative; don't implement a second
renderer if there is no concrete consumer gap.

## Native-runtime portability checkpoint · 2026-12-23

Started from the independently reviewed alpha.3 tip
`fce13bf9f8f46611db4ca45dfc7104aa9561be36`. This checkpoint retains
**0.1.0-alpha.3** pending independent review. The renderer and package
metadata are unchanged; the deliverable is repeatable platform evidence.

### Decisions

- Execute the same installed npm tarball in real runtimes, not a Node
  compatibility mock, a workspace symlink or a registry install of the
  historical stable version. The isolated installer leaves only lume-ssr
  in node_modules. A shared fixture uses standard Fetch/Streams and identical
  inputs; only the native server startup/shutdown differs.
- Verify a slow direct reader separately from HTTP delivery. The renderer
  limits controller writes based on demand, not transport or application
  memory. HTTP runtimes may coalesce chunks. The native server fixture waits
  for both response shells before settling either application promise,
  then resolves in reverse order, checks isolation/escaping/nonces, and
  verifies cancellation through an actual client disconnect. No claim
  about exact network chunk boundaries or browser DOM execution follows.
- Keep request cancellation in standard AbortSignal and user-owned work.
  No core change is needed for Deno's version-specific legacy abort
  behavior; both its default and documented opt-in fixed behavior passed.
  In the default mode Deno warns that successful completion can also abort
  the signal. The intentional disconnect produces host AbortError logs
  from Deno's fetch/serve internals, not a late Lume recovery; the assertion
  checks the request signal before rejecting the abandoned work and checks
  zero registered recovery calls thereafter.
- Native JSX/TSX is optional authoring syntax, not a new dependency.
  Bun's native production and development transform executed the existing
  TSX consumer; Deno checked and executed both. TypeScript remains an
  independent strict check for Bun/Node. Deno's npm-local tarball limitation
  is handled by an ordinary npm offline install and manual node_modules
  resolution, not by changing package exports.

Primary references: [Bun HTTP server](https://bun.com/docs/runtime/http/server),
[Bun JSX](https://bun.com/docs/runtime/jsx),
[Deno HTTP server](https://docs.deno.com/runtime/fundamentals/http_server/),
[Deno request abort behavior](https://docs.deno.com/runtime/reference/deno_serve_legacy_abort/),
[Deno JSX](https://docs.deno.com/runtime/reference/jsx/) and
[Deno local unpublished packages](https://docs.deno.com/examples/local_unpublished_packages_tutorial/).

### Verification

On Linux x86_64, downloaded pinned official binary packages from npm into
isolated scratch: `@oven/bun-linux-x64@1.5.0` and
`@deno/linux-x64-glibc@2.9.10`. Executables reported Bun 1.5.0 and Deno
2.9.10 (V8 15.8.62.23-rusty, TypeScript 6.0.3). Node/npm pack installed
`lume-ssr-0.1.0-alpha.3.tgz` offline, with one package and no runtime
dependencies. New `node scripts/check-portability.mjs /path/to/bun /path/to/deno`
executes the standalone escaped inventory, all six public exports, existing
packed stream fixture, native TSX (production and development, with Deno
typecheck), and new `scripts/consumer/portability.mjs`. Both passed. Use
`-` to skip a missing runtime. No browser, edge-host or public server
deployment is made by this check.

The additional direct stream assertions verified default and custom response
headers/status, nested async children, identical abort object reason, zero
writes while unread, one write for the shell and one after the next read,
demand-gated recovery, and quiet cancellation of a pending read plus no late
output/recovery. Both native HTTP servers (`Bun.serve`, `Deno.serve`) verified
status and header propagation, CSP script-free buffered async recovery,
concurrent progressive shells with distinct nonces, reverse completion
and escaped output, and disconnect forwarded through the request signal.
Repeated the full native HTTP fixture three additional times on each
runtime and once on Deno with `--unstable-no-legacy-abort`; all passed.
No proven runtime discrepancy required modifying `src/`.

Node regression: **142/142** independently passed on 18.20.8, 20.20.2,
22.24.0 and 24.24.0, with strict unhandled rejections. Retention probe and
slow-reader source-write probe passed on all four (0 writes unread,
1 shell/15,796 bytes, 9 writes/540,620 bytes after eight more reads).
The previous clean-package checker with TypeScript 5.9.3 passed all four
Node engines and strict production/development TSX. Browser code is
unchanged from alpha.3; its previous 18 HTTP scenarios per Chromium and
Firefox are not a fresh browser run in this checkpoint.

### Resume after review

Review the added fixtures and docs and independently run the exact packed
consumer on both native engines. If accepted, consider this a verified
portability milestone, increment only to an unused 0.x prerelease after
checking the registry, and record a changelog entry with no runtime behavior
changes. No tags or publication. Cloudflare Workers and actual managed
edge hosts remain unverified; do not turn a web-standards design goal into
a test claim. Next, assess coherent product readiness with a clean consumer
that serves a realistic server-rendered page and native form/navigation
without lume-js or mandatory client JS. Prefer documented examples and
tests that prove the simple path; do not add a router, framework, client
runtime or speculative features.

## Independent review and alpha4 handoff

The independent portability reviewer checked the exact checkpoint
`a4b709ec2d4219a8de65f8617e56143e5b44330e`. Both actual Bun 1.5.0 and
Deno 2.9.10 passed the offline packed checker, including native ESM/TSX
and HTTP. The reviewer also verified Deno's non-legacy abort option, the
strict TypeScript packed check, 142/142 tests on all four Node versions,
retention and slow-reader probes.

One host-contract qualification was reproduced on Deno 2.9.10 in three
trials each with legacy and non-legacy abort behavior, using an actual
packed Lume HTTP handler:

| Observation | Default Deno 2.9.10 | `--unstable-no-legacy-abort` |
| --- | --- | --- |
| Successful response: request.signal aborted | Yes | No |
| Deliberately disconnected incomplete Suspense response: request.signal aborted | Yes | Yes |
| `info.completed` resolved on successful response | Yes | Yes |
| `info.completed` resolved on deliberately disconnected response | Yes | Yes |
| Registered progressive onError called after disconnect and late rejection | 0 | 0 |

Deno's host printed AbortError for the intentional disconnect. The
[documented abort option](https://docs.deno.com/runtime/reference/deno_serve_legacy_abort/)
is the appropriate tested way to obtain disconnect-specific signals on
this version; the completion promise alone did not distinguish the
successful and incomplete deliveries in this probe. This is a
documentation clarification, not a Lume runtime regression. Qualify
the portability guide accordingly and describe Fetch-compatible server
integration without claiming tests on Workers, Hono or other managed
edge hosts. Only JSDoc comments changed in src/core/stream.js.

The registry was rechecked before versioning: it still contained only
0.0.0 and 1.0.0. `0.1.0-alpha.4` was unused. This is a meaningful
pre-1.0 milestone because previously unverified runtime portability now
has reproducible package and server evidence. Package and lock metadata
are advanced together, and CHANGELOG records the scope. No runtime
behavior change, dependency, publication or tag.

After the review qualifications and version bump, re-ran the actual
offline `lume-ssr-0.1.0-alpha.4.tgz` package and portability checkers:
Bun 1.5.0 and Deno 2.9.10 passed ESM, native TSX production/development,
all six exports, direct controlled streams and native HTTP. Deno's
native typecheck passed; TypeScript 5.9.3 packed consumer checks passed.
All 142 tests passed again independently with strict unhandled rejections
on Node 18.20.8, 20.20.2, 22.24.0 and 24.24.0. Cancellation retention
and pressure probes still passed on each version (0 writes unread,
1 shell/15,796 bytes, 9 writes/540,620 bytes after eight more reads).
The browser code is unchanged; alpha.3's prior browser evidence remains
the latest browser run. No managed edge service was exercised.

### Next: product readiness

Demonstrate and validate a small but realistic standalone application
using the packed package with ordinary server navigation and native
HTML form submission, accessible validation/error states and escaped
user-provided data. Confirm the basic workflow with JavaScript disabled
and on a verified runtime. Assess package exports, docs and desired
server/browser boundary against that concrete consumer before deciding
on further primitives. No default client runtime or framework expansion.

## Standalone consumer checkpoint (pending independent review)

Base: `6b4df78f4208c568e3739dbc8f9995567dce726b`, 0.1.0-alpha.4.
The concrete question is whether the package is a useful standalone
renderer in a small real application, rather than merely passing rendering
fixtures.

### Decision and evidence

- **Use ordinary application code at the HTTP boundary.** The
  [workshop inventory example](../../examples/inventory/README.md) owns
  its Fetch-style routing, validation and temporary request state. A small
  built-in Node HTTP adapter binds only to loopback. Its GET search, native
  POST quantity/note validation and 303 receipt flow need no routing,
  form-state, client-runtime, compiler or framework addition to the renderer.
  The same handler executes on Bun and Deno. No lume-js or other dependency
  is installed in the packed consumer.
- **Choose buffered rendering when the status is meaningful.** The
  application awaits `renderDocument` before constructing its Response.
  Server validation returns a 422 page with the same form component,
  error summary links and field descriptions. Success redirects to a GET
  receipt, so refresh doesn't submit again. Escaped search and note values
  are element children or known prop values. The real browser receives
  no script under its script-free CSP; CSS is served locally.
  There is no demonstrated progressive-rendering benefit for this consumer.
  Do not add a form API, client state or a second streaming renderer.
- **Treat the example honestly as a local synthetic demo.** The request
  is recorded in an in-memory map, not an actual reservation. There is
  no authentication, CSRF protection, database or production input-resource
  enforcement. The application cannot be inferred safe for public
  deployment from these fixture tests. Forms remain ordinary HTML.
- **No core changes were necessary.** The application validates that the
  existing primitives are enough. Keep the test and the developer journey
  reproducible rather than expanding the public API for a non-existent
  problem.

### Verification

`node scripts/check-inventory.mjs <playwright-core path> <chromium path or
firefox> [bun path] [deno path]` uses a clean offline npm pack consumer and
asserts only lume-ssr is installed. `- -` runs the HTTP assertions without
browser tooling. No tooling becomes a runtime dependency.

- Node 18.20.8, 20.20.2, 22.24.0 and 24.24.0, Bun 1.5.0 and Deno 2.9.10:
  actual packed app handler verifies search and text/attribute escaping,
  quantity/item/duplicate-field/length validation, 422, 415, 413, 404,
  405, POST 303, receipt GET refresh and non-existent receipt. The four
  Node engines additionally exercise the actual loopback HTTP adapter
  with real GET, POST without automatic redirect and receipt retrieval.
  Bun/Deno execute the Fetch handler directly; their native server
  behavior is separately covered by check-portability.
- Chromium 158.0.8127.0 and Firefox 153.0, each JavaScript disabled and
  enabled, use the packed app's actual Node 24 HTTP server: keyboard
  skip link and field-error link, native search and back, 422 preserving
  values and labels, corrected request and 303/GET receipt, reload and
  back navigation. Literal HTML-looking query/note text remains inert
  and round-trips. No script, page error or off-origin network request.
  The test verifies no horizontal overflow at 320px and 1024px, not a
  full visual or assistive-technology audit. Playwright Core 1.62.1.
- Strict unhandled-rejection core suites: 142/142 each across all four
  tested Node versions. Clean package check and strict production/development
  TypeScript 5.9.3/TSX pass. Existing native Bun/Deno portability runner
  passes, with the already-documented deliberate disconnect warnings.
  No core/stream/types edits and no new dependencies. Existing stream
  fixture and benchmark evidence do not depend on this example.

### Resume after independent review

Version remains 0.1.0-alpha.4 pending review. Verify the exact
packed consumer and actual browser workflow, particularly trust
boundaries, field error associations, native redirect/back behavior,
and script-free CSP. Address review findings before any unused
pre-1.0 prerelease increment, and keep all work on the evolution branch.

The preceding milestones plus this real consumer establish a credible
HTML-first standalone prerelease foundation. Next assess public-package
readiness as a new adopter (fresh setup, API documentation accuracy,
security/trust boundaries, types and reproducible checks). Fix only
concrete obstacles; do not widen renderer scope merely because it is
possible. A published beta/stable release, package tags, managed edge
claims, production stock system and full assistive-technology validation
are outside this checkpoint.


## Independent review and alpha5 handoff

The independent read-only reviewer checked the exact checkpoint
`7a95cb0c849d16b87c1afebe0359f89213640667`. A fresh packed consumer passed
the Node/Bun/Deno handler assertions and both actual Chromium and Firefox
flows with JavaScript off and on. Additional duplicate/empty/Unicode form
cases, literal inert SVG-looking text and receipt-isolation probes passed.

One real integration boundary issue was identified and reproduced:
Node's actual HTTP parser accepts TRACE, then the Fetch Request constructor
rejects it, yielding the adapter's generic 500 and error log. In an
independent local raw HTTP probe with Node 24.24.0, CONNECT was dispatched
outside the ordinary Request path and received no response; TRACK was
rejected by the parser with 400. The Fetch Request constructor rejects
all three methods. The small adapter now explicitly returns 501 for
forbidden methods it receives and handles Node's separate CONNECT event
without tunneling. The app still uses 405 with a route-specific Allow
header for unsupported Fetch-compatible methods. Raw loopback assertions
verify TRACE and CONNECT 501 and TRACK parser/adapter rejection on all four
Node versions. This belongs at the demo adapter boundary, not inside the
renderer.

HEAD now returns the same status and headers as GET without a body,
including missing pages and the CSS resource; it does not create a
receipt or run POST validation. Direct Fetch assertions check HEAD/GET
parity on Node, Bun and Deno and the Node loopback test checks an actual
HEAD response. No new framework helper or public API is needed.

A separate package-readiness item remains: relative README links to docs
and examples are not included in the tarball and may not work for a fresh
registry adopter. Address this deliberately in the next readiness audit,
rather than changing package contents or link policy in the example
milestone.

The registry was checked before bumping: only historical 0.0.0 and 1.0.0
were present; 0.1.0-alpha.5 was unused. Increment package and lock metadata
together because this is a reviewed real-consumer readiness milestone.
No tag, publication, stable release, renderer change or dependency change.

Final packed alpha.5 verification after the review fixes and metadata
change: 142/142 core tests on Node 18.20.8, 20.20.2, 22.24.0 and 24.24.0
with strict unhandled rejections; new inventory Fetch and actual Node
adapter checks on each engine (including raw forbidden methods).
Bun 1.5.0 and Deno 2.9.10 passed the direct inventory handler checks
including HEAD. The clean package ESM and production/development TSX
consumer passed using TypeScript 5.9.3. Native portability check passed
on Bun and Deno, including actual HTTP fixtures; Deno's already documented
host disconnect warnings remain expected. The complete native browser
inventory workflow passed again on Chromium 158.0.8127.0 and Firefox 153.0,
each with JavaScript disabled and enabled. All runs installed the local
packed 0.1.0-alpha.5 with no runtime dependency. Existing core/stream
browser tests were not rerun for example-only changes.

Next milestone: fresh-adopter package readiness. Inspect the tarball,
installation/discovery documentation, links, exports, types and current
security/trust contract with a new consumer, then fix only demonstrated
obstacles. Keep the independently usable renderer small and portable.

## Fresh-adopter package checkpoint (pending independent review)

Base: `07e24117eea896a342d3d01010564d3a27b9a7b3`, 0.1.0-alpha.5.
This checkpoint tests the experience of an external developer installing
an actual tarball, not resolving source from a repository or relying on a
workspace's ambient dependencies. No version increment until review.

### Decisions and reproduced observations

1. **Keep compatibility subpaths and make them typed.** In a fresh alpha.5
   install, TypeScript 5.9.3 emitted TS7016 for each of `lume-ssr/jsx`,
   `lume-ssr/render` and `lume-ssr/utils` under both NodeNext and Bundler
   resolution. The JavaScript modules are already public exports; removing
   them would break existing imports. Add matching declaration modules
   that re-export the same root declarations (including the nominal
   SafeString class) plus the two existing utility functions. Put each
   `types` condition first, consistent with the
   [TypeScript ESM resolution documentation](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-7.html).
   All six import paths still resolve to the same JavaScript modules. No
   new runtime API, dependency, generated declarations or CommonJS promise.
2. **Put version-matched user resources in the package.** The alpha.5
   tarball contained 17 files and none of the README's linked docs,
   examples or security policy. npm
   [renders the README on the package page](https://docs.npmjs.com/about-package-readme-files/)
   and historically [rewrites GitHub-relative links](https://blog.npmjs.org/post/109508231330/nicely-presented-markup).
   Relying on that can lead a new adopter to stale default-branch content,
   and the local package had nothing for an offline read. Use explicit
   online links to the current evolution branch, clearly described as
   living docs; supply the exact installed version's four user guides,
   security policy, changelog and two runnable ESM examples in the package.
   Ship neither the decision history nor tests, benchmarks, build tools or
   development dependencies. The package check verifies the allowlist,
   installed relative link targets, actual source targets for the online
   file links, and invokes the bundled standalone example and inventory
   server. This avoids a prepack transformation or relying entirely on a
   moving branch; the actual registry page of an unpublished version was
   not rendered or tested. The README now includes a POSIX-shell pack and
   install sequence and a tested TypeScript 5.9.3 setup, with precise
   language for an unpublished prerelease and optional client behavior.
3. **Consume ignored eager rejection paths, not application work.** In an
   exact baseline Node 24 strict-unhandled-rejection process, a void element
   or nonempty dangerouslySetInnerHTML rendered correct synchronous HTML
   but then terminated on a rejected ignored child; a caught invalid-tag
   throw also terminated on a different orphaned child rejection. Observe
   known discarded children on the void/raw/failure paths with a separate
   native-promise-only observer. Preserve the original synchronous return
   or throw; do not await children or invoke callback recovery. Crucially,
   assimilating a custom thenable on an ignored path would start new work.
   Use the intrinsic Promise then method to check for a native Promise slot
   without reading a child object's then property, inspect nested own
   indexed data descriptors without calling getters, and track repeated
   promises/arrays weakly to stop cyclic discarded graphs from scheduling
   an endless observation loop. Leave the existing stream-specific observer
   unchanged. Direct renderChildren also observes unvisited siblings after
   synchronous conversion failure. Regression tests include nested arrays,
   a never-settling ignored child, original tag/component errors, ordinary
   cross-realm and subclass promises, throwing/lazy then getters, inert
   nested array getters, repeated and cyclic inputs. This is not application
   cancellation: components, trusted plugins and exotic Promise
   constructor/species hooks remain application-owned, and the previous
   eager buffered recovery distinction remains. The raw HTML and trust/name
   validation contracts are unchanged.
4. **Preserve CSS custom property names.** The baseline style object
   `{"--accentColor":"red","color":"var(--accentColor)"}` emitted
   `--accent-color` and therefore could not resolve its own property.
   [CSS Variables Level 1](https://www.w3.org/TR/css-variables-1/#defining-variables)
   defines case-sensitive custom property names. Preserve keys beginning
   `--` in formatStyle; ordinary camel-case conversion and HTML encoding of
   every key and value remain. Test actual case preservation, normal
   property conversion and the quote/ampersand encoding of inert marker
   strings. No CSS value policy or style API growth.

### Verification

- Baseline: actual npm pack, clean offline install, 17 files,
  15,723 packed / 48,642 unpacked bytes; the runtime source files totaled
  33,390 bytes. Checkpoint: 30 files, 36,452 packed / 109,207 unpacked bytes;
  runtime source files 35,558 bytes (+2,168). The extra ~20 KB compressed is
  principally the version-matched guides, example source and changelog;
  no additional package dependency or browser-runtime code. The package
  install lock contains exactly the consumer and lume-ssr.
- Exact copied code snippets from the packed README ran in a clean ESM
  consumer under Node 24 with the optional TypeScript 5.9.3 dev compiler.
  Output: `<ul><li>Tea &amp; coffee</li><li>&lt;Seasonal&gt;</li></ul>` and
  `<p>Hello A &amp; B</p>`. The independently reusable
  `node scripts/check-package.mjs /path/to/tsc [other-node-paths...]`
  now also checks all six import and declaration targets, installed
  docs/examples, strict production/development automatic and classic JSX
  under NodeNext and Bundler, nominal SafeString identity and actual native
  example HTTP response. The bundled inventory demo remains loopback-only
  fictional data; don't deploy it as a stock system.
- All **149/149** tests passed with strict unhandled rejections on Node
  18.20.8, 20.20.2, 22.24.0 and 24.24.0, including seven new cases across JSX
  and attribute tests. Retention and slow-reader probes passed on all four
  (0 writes unread; 1 shell/15,796 bytes; 9 writes/540,620 bytes after eight
  more reads). Clean packed Bun 1.5.0 and Deno 2.9.10 native ESM/TSX and
  direct/native HTTP portability passed again; expected Deno host warnings
  are unchanged. Inventory Node/Bun/Deno Fetch handler and Node adapter
  assertions passed; the final browser workflow packed this checkpoint.
- Chromium 158.0.8127.0 and Firefox 153.0 with Playwright Core 1.62.1 each
  passed all 18 real HTTP stream scenarios and the complete native inventory
  GET/POST/receipt workflow with JavaScript both disabled and enabled.
  Separate computed-style checks using the serialized sample in both
  browsers returned custom property `red` and computed `rgb(255, 0, 0)`.
- The production benchmark kept equivalent 17,757-byte output. On Node
  24.24.0, a ten-pair comparison against the packed baseline after the
  rejection fix measured median 5,384 vs 6,054 pages/s. After the CSS fix,
  a ten-pair run measured 4,866.5 vs 4,674 pages/s. The final native-only
  cleanup checkpoint measured 4,875 vs 5,017.5 pages/s in ten alternating
  pairs. Shared-machine
  throughput and run order vary, as in earlier milestones. No consistent
  direction or new performance claim; the normal path remains synchronous.

### Resume after independent review

Review this exact checkpoint and verify the packed adopter path, the new
subpath declarations, ignored-rejection behavior (using a strict process),
custom property encoding, and actual package contents. Fix concrete
reviewer findings and only then consider a new unused 0.x prerelease with
package/lock/changelog together. Keep the historical 1.0.0 and published
registry untouched; tags and publication are solely the maintainer's
later decision. Use an explicit prerelease distribution tag if later
publishing, rather than inadvertently replacing the historical latest.

The evidence now supports an HTML-first standalone prerelease, subject to
review: consumers can install one small dependency-free runtime, use plain
ESM or optional typed JSX on measured runtimes, see the exact-version docs,
and run native search/forms or progressive streaming with documented
limits. No additional core primitive emerged from the workshop consumer.
A general router, client framework, extra component system, managed edge
hosting claims, mixed JSX provider guarantees, a full production security
or assistive-technology audit, and stable release are not justified by
this scope or evidence. Prefer new work only for a demonstrated consumer
obstacle, rather than a feature checklist or arbitrary version bumps.

## Independent review and alpha6 handoff

The independent reviewer went through the exact checkpoint
`89641f697940da5f8f817792dfaba2fddc4d2bcd` from a fresh clone. They confirmed
149/149 tests on each of Node 18/20/22/24, the retention and slow-reader
checks, the exact 30-file 36,452-byte tarball, its guide links and copied
README ESM/TSX examples, and all six typed exports with TypeScript 5.9.3
under NodeNext and Bundler in production/development automatic and classic
JSX. The real Bun and Deno native HTTP/TSX tests passed. Extra strict
subprocess probes covered cross-realm and ordinary subclass promises,
lazy thenables, throwing accessors, cyclic/repeated inputs, void/raw
rendering and preservation of the original error. The reviewer verified
actual computed custom-property color and all 18 stream HTTP scenarios
in each Chromium and Firefox, plus the native inventory navigation and
form workflow with JavaScript disabled and enabled.

No additional concrete blocker was found. The deliberately narrow cleanup
only handles already-started native promises on renderer-owned discard or
synchronous-failure paths. Exotic constructor/species hooks and work that a
successful component or trusted plugin discards remain application-owned.
The associated trust and cancellation contracts are unchanged. Versioning
this reviewed milestone is justified by actual new-adopter package
readiness and reproducible defect fixes; there is no reason to enlarge the
renderer API or invent another primitive at this point.

`npm view lume-ssr versions dist-tags --json` and the public registry's
read-only JSON endpoint on December 23 returned only 0.0.0 and historical
1.0.0, with latest pointing to 1.0.0. Advance package and lock metadata
together to the unused **0.1.0-alpha.6** and record the changelog. Do not
create a tag or publish. The historical latest is not modified. Runtime
source and tests are exactly the independently reviewed checkpoint; this
handoff changes only the release metadata, changelog and decision record.

### Final broader quality gate

Evaluate the whole package afresh as an independently useful prerelease,
not as a stable or production-certified release. The evidence so far
supports script-free HTML-first forms and optional progressive streaming,
plain ESM and optional typed JSX on measured Node/Bun/Deno versions, zero
runtime dependencies, a documented trust boundary and reproducible package
checks. Known remaining uncertainties are mixed JSX providers and
unmeasured managed edge runtimes, application-owned cancellation of
render-stage work, exotic promise hooks, performance on dedicated hardware,
and production security/accessibility of an application made with the
renderer. Native form demo limitations are intentional and documented;
these are not claims of general production readiness. Fix only materially
reproduced problems that block or mislead an adopter; do not add speculative
features. If the broader independent gate confirms this foundation, stop
this development run with the unpublished alpha line intact and let the
maintainer decide whether and how to publish.

### Post-version verification

- Tested actual metadata-updated alpha.6 on Node 18.20.8, 20.20.2,
  22.24.0 and 24.24.0: the full strict suite passed 149/149 in each
  engine and the retention/pressure probes matched the reviewed
  checkpoint. The first Node 22 run reported 148/149; the failure
  identity and assertion were lost by a tail-only capture. Immediate
  full-output rerun and 12 additional full-output runs on Node 22
  all passed 149/149. Cause was not established; do not infer a
  timer-order issue or claim flake-free tests. No test change or runtime
  behavior change is made in this version metadata bump.
- The actual alpha.6 pack passed the clean strict TypeScript 5.9.3 ESM,
  six-export, NodeNext/Bundler production/development/classic TSX
  consumer, guide and bundled inventory server checks, with the four
  Node stream consumers in the first post-version pack run. After the
  scratch environment reconnected, reconstructed the same metadata
  changes from the exact verified 89641f6 tree and confirmed no source,
  typing, test, README or example changes. Re-ran Node 24 core,
  retention/pressure, clean strict package and native HTTP/TSX checks
  in Bun 1.5.0 and Deno 2.9.10. Both runtimes passed actual installed
  alpha.6, and the inventory handler tests passed Node/Bun/Deno plus
  Node HTTP adapter. The already documented host warnings on Deno's
  deliberate disconnect remain. The browser code and examples are
  identical to the independently verified checkpoint; no additional
  browser run was necessary for a metadata and changelog change.
- Final package: 30 files, 36,792 bytes compressed / 110,288 unpacked.
  Runtime sources remain 35,558 bytes exactly. All six export targets,
  packaged documentation and both bundled examples are present.
  No tag, publish, dependency or API change beyond the reviewed
  checkpoint.

## Scoped JSX compatibility checkpoint (pending independent review)

Base: `e2753ac238974862d2da53fbb6780ea674efb4db`, 0.1.0-alpha.6.
A focused final-gate check found a concrete type-level integration blocker,
not a missing renderer feature. Importing `h` and `renderToString` from a
plain TypeScript file in a clean packed consumer with React 18 types failed
strict compilation in both NodeNext and Bundler modes (TS2300 duplicate
`JSX.Element`, TS2411 incompatible intrinsic attribute declarations). The
React-only control passed. Mixing automatic React JSX with classic Lume
JSX also produced TS2786. The root ambient declaration was identical in
alpha.5 and the original main, so this predates the alpha.6 package work.

React 19, Preact and Hono automatic-provider controls compiled before
the change, but even a plain import of the renderer unexpectedly introduced
an unrestricted global `JSX.IntrinsicElements` index (the no-Lume control
reported TS2503 for the absent ambient namespace).

### Decision and migration

Use the factory's scoped JSX namespace: change the existing
`declare global { namespace JSX ... }` to
`export namespace h { namespace JSX ... }`. TypeScript checks
[the named classic factory's JSX namespace](https://www.typescriptlang.org/docs/handbook/jsx.html)
before its global fallback; see
[per-file JSX factory selection](https://www.typescriptlang.org/tsconfig/jsxFactory.html).
The automatic production and development runtime entry points already
export their own scoped namespace; leave them intact. No runtime source,
runtime export, package export map, dependency, or peer dependency changes.

The intentional type-level compatibility tradeoff is that an adopter no
longer gets lume-ssr's ambient `JSX.Element` just by importing a rendering
function. Import `Element` explicitly from the root, use `h.JSX.Element`
with the named factory, or use
`import type { JSX as LumeJSX } from 'lume-ssr/jsx-runtime'`. All three type
forms were verified. Classic JSX should import the factory as a named
binding and configure the matching pragma or factory name (including a
named import alias); code relying on a global fallback for other factory
expressions must migrate. Do not add an ambient-namespace shim or another
public rendering API. Scoped type coexistence does not allow sharing
virtual nodes/components between different JSX renderers.

The optional repository checker `node scripts/check-jsx-coexistence.mjs`
packs the local package and installs pinned TypeScript 5.9.3 and each
provider into distinct temporary consumers; pass `--offline` if those
packages are already cached. It is not shipped in the package and adds
no dependency to the repository's package metadata. The checker compiles
a provider-only control, then a plain non-JSX Lume import, then per-file
provider/Lume automatic JSX plus classic named and aliased factory/fragment
cases and explicit migration types. It uses strict NodeNext/Bundler,
no skipLibCheck, both production and development automatic JSX transforms,
and negative ambient-type and React unknown-tag assertions.

### Validation and handoff

The new checker against the exact unmodified alpha.6 archive failed as
expected (React18 TS2300/TS2411 and unused negative ambient assertion),
after its provider-only control compiled. Earlier temporary prototype
fixtures with the scoped declaration passed plain and mixed JSX in strict
NodeNext/Bundler and both automatic transforms for React 18.3.1 with
@types/react 18.3.33, React 19.3.1 with @types/react 19.3.4, Preact 11.3.0,
and Hono 5.0.5; ambient-negative probes matched their no-Lume controls.

The final new checker completed all 16 provider/resolution/transform
combinations on the actual patched tarball, each with its three strict
compilations (provider-only, plain import, mixed provider). The ordinary
packed package checker with Node 22/24 stream paths also passed: all six
exports, bundled guides and demo server, ESM, strict TypeScript 5.9.3
production/development/classic JSX under NodeNext and Bundler. Separate
classic React18 plus classic Lume files in one project passed in both
resolutions. The scoped Lume types did not relax React's own tag checks.

Repeated full-output strict Node 22.24.0 tests on exact alpha.6 before the
type-only change ran 20 consecutive times with 149/149 passes each. The
previous single unidentified 148/149 count remains an unexplained
transient; no test modification, reproduced cause, or flake-free claim.
After the declaration change, strict core tests on Node 22.24.0 and 24.24.0
also passed 149/149; the actual packed native Bun 1.5.0 and Deno 2.9.10
portability checks passed. The Deno host's known disconnect warning
remains. Browser/runtime source and examples are unchanged, and no new
browser behavior claim is made.

Independent review should rerun the actual packed compatibility checker
and base package fixtures before any unused pre-1.0 prerelease increment.
No tag, publication or version bump at this checkpoint.

## Independent review and alpha7 handoff

The independent reviewer accepted exact checkpoint
`d71ed26405130042956b783b0bc2f704c162a85b` from a fresh packed consumer.
The added optional offline checker passed all 16 provider, module-resolution
and automatic-transform configurations, 48 strict compilations covering
provider-only controls, plain Lume imports and mixed JSX. On the exact
unmodified alpha.6 commit `e2753ac238974862d2da53fbb6780ea674efb4db`, the
same regression checker failed after the successful provider-only control:
TS2578 for the ambient-negative assertion, TS2300 for duplicate JSX.Element
and TS2411 for conflicting intrinsic attributes. The reviewer also
confirmed classic React18 and classic Lume coexist in one project and
named factory aliases and fragments work. No material issue identified.

The standard actual clean-package checks passed all six typed exports,
ESM, strict TypeScript 5.9.3 production/development/classic TSX with both
NodeNext and Bundler. The reviewed tarball contained the intended 30 files,
37,490 bytes compressed, with no internal decision log, developer tooling,
runtime dependency or peer dependency addition. Node 24.24.0 strict
core tests passed 149/149. Actual packed Bun and Deno ESM/TSX and HTTP
checks passed.

The registry was rechecked before this bump: `npm view lume-ssr versions
dist-tags --json` returned only 0.0.0 and 1.0.0, with latest at 1.0.0.
Advance the unused **0.1.0-alpha.7** prerelease metadata and changelog,
not the historical published latest. This is a reviewed, material
type-adoption improvement; package source, type declarations and fixtures
are identical to the accepted checkpoint. No runtime or export behavior
change, public API growth, new runtime dependency, tag or publication.

### Remaining final-gate limits

The mixed JSX tests establish type coexistence in the measured isolated
projects, not that it is safe to exchange component/virtual-node values
across renderers or use unsupported unnamed classic factories. Legacy
ambient JSX users should migrate to the scoped forms recorded above.
The earlier unidentifiable Node22 test-count transient remains
unexplained despite repeated full-output passes. Existing browser,
streaming, native-runtime and product tests cover their documented
cases; they do not certify managed edge hosts, production applications,
performance on dedicated hardware, full assistive-technology support,
or cancellation of caller-owned work. Unusual promise constructors and
species hooks remain application-owned. The next quality gate should
weigh the actual evidence and investigate only material reproducible
new problems. No additional API or arbitrary version bump is implied.

### Post-version verification

The actual local 0.1.0-alpha.7 pack contained 30 files, 37,538 compressed
bytes / 112,692 unpacked, and exactly the previous 35,558 runtime-source
bytes. Package and both root lockfile version fields match. All six
exports are present, with no new runtime/peer dependency, test tooling
or internal decision history in the tarball.

Reran the optional checker against the actual alpha.7 pack. All 12
React18/React19/Preact combinations passed (36 strict compilations). The
cloud scratch computer restarted before the Hono compiler ran. Reattached,
repackaged the same unchanged alpha.7 tree and resumed only Hono using a
temporary copy of the same checker with a provider selection filter;
all four remaining combinations passed (12 more strict compilations).
All 16 provider/NodeNext-or-Bundler/production-or-development JSX
configurations therefore passed across the two runs; the committed fixture
itself is unchanged from the independently reviewed version.

Reran the standard actual alpha.7 packed ESM, six typed exports, strict
automatic production/development and classic TSX checks in NodeNext and
Bundler (TypeScript 5.9.3), bundled guide and example checks, and Node
22/24 packed stream consumers. Strict core suites passed 149/149 on
Node 22.24.0 and 24.24.0. Actual packed native Bun 1.5.0 and Deno 2.9.10
ESM, native TSX and HTTP checks passed, including the expected documented
Deno disconnect warning. The runtime, examples and browser fixtures
remain exactly as previously reviewed; no additional browser run or
runtime behavior claim was needed for this metadata-only advance.

## HTML parser and trust-boundary checkpoint (pending independent review)

Base: `b83d8cd5f61b87df88c11533ba1cd5eaddf13a0f`, 0.1.0-alpha.7.
A focused read-only final-gate probe used the exact installed tarball,
parse5 8.0.0 and Chromium 158.0.8127.0 on synthetic inert local documents
with network requests blocked. Ordinary quoted attribute values and
text children (including textarea, title, option and progressive template
text) and JSON state round-tripped HTML-looking text and literal closing
tag markers without introducing elements or attributes. Root markup,
`raw()`, explicit inner HTML, URL/CSS/handler/srcdoc policy and trusted
plugins remain application-controlled. This is not a security certification.

Three concrete HTML-facing gaps justified a narrow follow-up:

1. **Apply existing handler/boolean policy regardless of ASCII case.**
   In the exact base tarball, `onclick` and `onClick` omitted an inert
   function prop, whereas `OnClick`, `ONCLICK` and `oNClick` put the
   function's source in an attribute that the browser normalized to
   `onclick`. This is surprising source exposure, not a request to allow
   non-string handlers or a claim the inert function was executed. The
   parser also interpreted uppercase `SPELLCHECK={false}`,
   `DRAGGABLE={true}` and `Aria-hidden={false}` as true, false and absent,
   respectively, instead of the lowercase equivalents. The
   [HTML syntax rules](https://html.spec.whatwg.org/multipage/syntax.html)
   make these names ASCII case-insensitive. Recognize the event prefix
   and boolean ARIA/enumerated predicates case-insensitively, retaining
   existing lowercase normalization only for string event handlers.
   Preserve the other supplied spellings, including SVG `viewBox` and
   `stdDeviation`; do not normalize all attribute names. String event
   code still has to be trusted and its attribute value still escapes.
2. **Keep ordinary leading line breaks in valid preformatted HTML.**
   The [HTML parser](https://html.spec.whatwg.org/multipage/parsing.html#parsing-main-inbody)
   intentionally ignores the first LF after a textarea, pre or listing
   start tag. The exact baseline rendered a leading LF in a text child,
   but it disappeared from Chromium's textarea value or pre/listing
   text. For normal rendered children of these three named HTML elements,
   match the tag first (ASCII case-insensitively), prepend a sentinel LF
   when the serialized content starts with CR or LF, and let the parser
   consume it. This works after synchronous or asynchronous child
   composition, including arrays and fragments. Normal HTML parsing
   still normalizes CR/CRLF to LF. The ordinary renderer does not inspect
   other tags' content; their hot path is unchanged in semantics. Leave
   explicitly supplied `dangerouslySetInnerHTML` and trusted whole-element
   markup untouched: these are byte-level escape hatches, not value
   serialization. The inventory demo trims submitted note fields itself;
   do not change that application's validation policy.
3. **Don't treat text escaping as a code encoder.** The browser's script
   and style raw-text states don't decode HTML entities; a constant
   style with a quoted `content` value emitted escaped quotes and
   computed `none` instead of the intended text. The safe correction
   is not to disable escaping in raw-text elements: use an external
   stylesheet/script or `raw()` only for reviewed static code with no
   input interpolation. For data, use `serializeState`. See the
   [HTML raw-text rules](https://html.spec.whatwg.org/multipage/syntax.html)
   and [script content restrictions](https://html.spec.whatwg.org/multipage/scripting.html).
   Four old example styles and the two corresponding static/blog builder
   literals are fixed reviewed constant CSS, with no interpolated values.
   The blog Markdown example is trusted local content only, not a sanitizer;
   clarify that at its parser. No new sanitization, runtime dependency,
   public API or weakening of the existing trust model. The existing security
   policy already warns against treating HTML escaping as code safety and
   remains byte-identical; README and the API guide clarify raw-text parsing.

### Verification

The optional `node scripts/check-html.mjs /path/to/playwright-core/index.mjs /path/to/chromium`
(or `firefox` instead of the executable) installs the exact local tarball
in a clean isolated consumer. It verifies function source does not enter
mixed-case event attributes, browser boolean/ARIA behavior, SVG names,
CR/LF leading text in ordinary sync/async HTML children, explicit trusted
text behavior, inert attribute/child/state values, and computed CSS in a
script-free synthetic document with network requests blocked. No handler is
executed. Core regression tests also pin ordinary/uppercase tags, multiple
and absent leading line breaks, normalized event strings, null/boolean/object
event values and raw-text escaping.

- Current packed candidate: 30 files, 38,496 compressed / 115,176 unpacked
  bytes. Runtime source bytes 36,266 vs 35,558 at alpha.7. Zero runtime and
  peer dependencies; no fixture/tooling/decision history in the tarball.
- The production benchmark preserved the equivalent 17,757-byte HTML output.
  An intermediate implementation inspected every rendered string for a
  leading newline and measured 5,491 before vs 4,507.5 after pages/s in ten
  alternating pairs. Restricting inspection to preformatted tags avoids
  unnecessarily flattening ropes on the normal path. The final ten
  alternating pairs measured 4,428 before vs 4,435.5 after pages/s (Node
  24.24.0, shared host); performance is noisy and these checks establish
  output parity, not a speed claim.
- Final exact candidate passed **154/154** with strict unhandled rejections
  on each Node 18.20.8, 20.20.2, 22.24.0 and 24.24.0. Cancellation retention
  and slow-reader pressure passed each (0 writes unread, 1 shell/15,796
  bytes, 9 writes/540,620 bytes after eight more reads).
- Offline clean pack ESM, all six typed exports, strict TypeScript 5.9.3
  NodeNext/Bundler production/development/classic JSX and Node stream
  consumers passed. Actual installed Bun 1.5.0 and Deno 2.9.10 ESM/TSX and
  native HTTP/stream checks passed, with the documented deliberate Deno
  disconnect warning. Actual packed inventory Fetch and Node HTTP passed.
- Actual packed HTML parsing passed in Chromium 158.0.8127.0 and Firefox
  153.0. Both browsers also passed all 18 existing real loopback HTTP
  stream scenarios and packed inventory GET/form navigation with JavaScript
  enabled and disabled. The browser scripts are local test tooling.
- All seven legacy example builds (via `node --import tsx scripts/build.jsx`)
  and the separate static/blog generators passed. Verified generated
  static CSS preserves literal `'Segoe UI'` rather than entity text.
  The new fixture independently checks the computed raw-text style contrast.

Independently review this exact checkpoint before advancing the unused
pre-1.0 prerelease metadata. No version increment, tag or publication yet.
Then return to the overall product/readiness gate; do not invent features
to exhaust usage. Browser newline compensation applies only to the ordinary
HTML serialization path for these three tags, not an XML parser, arbitrary
trusted markup or every browser parsing normalization. Keep the documented
application-owned trust and cancellation boundaries.

## Independent review and alpha8 handoff

A separate read-only reviewer independently checked the exact renderer
checkpoint `90c44d443af4411b47849188a5c724e412802e79`. Strict core suites
passed **154/154** on each Node 18/20/22/24, retention/slow-reader probes,
clean packed six-export ESM and strict TypeScript NodeNext/Bundler
production/development/classic JSX, and actual Bun/Deno native HTTP.
The new packed HTML parser check passed both Chromium and Firefox, all
18 existing real loopback streaming cases each, and the packed inventory
navigation/form workflow with JavaScript disabled and enabled on both.

Additional focused independent probes confirmed that discarded inert
getters are not accessed, custom tags named `pre-foo`, `listing-card` and
`textarea-element` retain their ordinary serialization, an HTML PRE
containing a leading comment before a line break is not double-compensated,
and async CRLF/Fragment composition keeps the intended parsed value.
All six fixed CSS templates were confirmed static, with no interpolation
or closing style sequence, and seven builder outputs plus static/blog
generators (17 HTML files) preserved literal CSS quotes. The existing
security policy is byte-identical to the baseline.

No concrete new blocker arose in this bounded review. The registry was
checked again before versioning: only 0.0.0 and the historical 1.0.0 are
present, with latest pointing to 1.0.0. Advance the unused **0.1.0-alpha.8**
prerelease metadata in package and lock together and record the changelog.
No runtime, declarations, tests, examples, or policy changes in this
metadata bump. No tag or publication.

### Final broader quality gate

Review the whole exact alpha.8 package as an independently useful early
prerelease. Do not infer an application security/accessibility certification,
XML or managed edge runtime support, shared JSX component interoperability,
flawless performance, or caller-owned async cancellation from the current
positive tests. The previous Node22 transient was unidentified and did
not recur in subsequent captured runs; there is no flake-free claim.
Avoid new primitives or feature checklist expansion without a concrete
adopter obstacle. Existing evidence supports plain ESM and optional typed
JSX, dependency-free server-rendered forms/navigation, escaped data with
documented trust boundaries, and optional demand-controlled progressive
streaming.

### Post-version verification

The metadata-updated alpha.8 passed the actual offline pack checker:
all six ESM exports, TypeScript 5.9.3 strict NodeNext/Bundler, production,
development and classic JSX, packaged guide/demo and four Node stream
consumers. Strict full suites passed **154/154** each on Node 18.20.8,
20.20.2, 22.24.0 and 24.24.0, including retention and pressure probes
(0 writes unread; 1 shell write/15,796 bytes; 9 writes/540,620 bytes after
eight additional reads). Native Bun 1.5.0/Deno 2.9.10 ESM/TSX and real
HTTP checks passed; inventory direct Fetch and Node HTTP checks passed.
The documented deliberate Deno disconnect warning remains expected.
The actual alpha.8 packed HTML-text/attribute/CSS fixture passed Firefox
153.0 and Chromium 158.0.8127.0. The reviewed runtime and examples are
unchanged; existing 18 stream browser scenarios and inventory browser
checks were independently verified before the metadata-only bump.

Final package: 30 files, 38,553 compressed / 115,472 unpacked bytes;
runtime source bytes 36,266 exactly, no dependencies or peer dependencies.
The existing security policy remains byte-identical. No publication,
tag, runtime source or dependency change.

## Standalone quality review · 2026-12-23

Started at verified branch tip `9e2b04d3150b8d2f6737ed3b879d3c5088e2368d`.
The alpha.8 tarball installed offline as the only package and passed the
existing ESM, strict TSX and Bun/Deno fixtures. A separate consumer exposed
three gaps in everyday component use and a failure in the Node recipe.

### Why keep this library small

A backend can use one row component for static files, request-time fragments
and complete HTML forms. A slow cell can become async without changing the
component's place in the tree. Plain ESM needs no transform. For a page
whose status depends on success, await the final HTML. To serve slow regions
progressively, opt into the inline script contract by registering Suspense
boundaries. The workshop example demonstrates where buffered HTML is enough.

Other renderers also solve parts of this problem. React offers
[static markup](https://react.dev/reference/react-dom/server/renderToStaticMarkup)
and an asynchronous [prerender API](https://react.dev/reference/react-dom/static/prerender).
[Preact](https://preactjs.com/guide/v11/server-side-rendering/) separates
synchronous and asynchronous string rendering.
[Hono JSX](https://hono.dev/docs/guides/jsx) also has async components,
streaming and nonce support. The README in the benchmark's locked
`@kitajs/html` 4.2.13 calls for explicit `safe` on dynamic text.
The reason to choose lume-ssr is the combination of immediate synchronous
results, one awaitable string path, automatic child escaping and a small
dependency-free package that works inside an existing server. Keep routing,
state and client behavior outside the renderer. No framework migration or
speed ranking follows from this comparison.

### Corrections and tradeoffs

1. **Honor automatic JSX compiler output.** In a separate ESM consumer,
   `<Row {...fields} key={id} />` passed strict TypeScript 5.9.3 but the
   emitted module failed to load. Native Bun 1.5.0 and Deno 2.9.10 also
   reported the missing root export. The [TypeScript transformer](https://github.com/microsoft/TypeScript/blob/v5.9.3/src/compiler/transformers/jsx.ts#L260-L286)
   deliberately falls back to `createElement` in this case. Add that named
   root binding with the factory signature, drop the explicit key and call
   `h`. It is compiler support. The default export and six package paths
   stay intact. Reordering props by hand would leave valid TSX broken.
2. **Separate JSX input from component arguments.** A single element or
   text child of a typed `Component` produced TS2322 or TS2747 even though
   the function received the correct array at runtime. Use TypeScript's
   [LibraryManagedAttributes](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-3-0.html#support-for-defaultprops-in-jsx)
   in the scoped classic and automatic namespaces. Adapt the general
   `Child[]` prop at JSX call sites. Keep the function's array type for
   code using `children.map`. Preserve required props, narrower tuples,
   invalid-child errors and the absence of a global JSX namespace.
3. **Handle children passed through classic props.** The typed classic
   input `<div children="text" />` emitted an empty div, as did a component
   with children in a spread. Use own children when no positional children
   are present, normalize once before components and plugins, and observe
   native promises in overridden slots. This changes direct `h` calls
   that previously ignored a children prop. Remove that prop to keep
   intentionally empty output. Ordinary escaping, explicit raw exceptions
   and tag validation apply as before. The renderer only sees the final
   props and arguments that JavaScript actually passes.
4. **Handle Node stream failures in the guide.** The old bare
   `Readable.fromWeb(stream).pipe(res)` terminated isolated Node 18 and 24
   servers on an async root rejection with an unhandled error event.
   Use [pipeline](https://nodejs.org/api/stream.html#streampipelinesource-transforms-destination-callback)
   with a catch in the Node recipe. A failed pipeline may already have
   destroyed the connection. Buffer to guarantee a chosen HTTP error
   response. No Node dependency or server adapter in the universal core.

### Lead checks before independent review

- The new factory and classic children tests failed on the original source.
  The updated packed fixtures in `scripts/consumer/page.tsx` and `classic.tsx`
  also failed against the original declarations. Both now compile and run
  under strict TypeScript 5.9.3 with NodeNext and Bundler. The automatic
  fixture runs under production and development transforms on Node,
  Bun 1.5.0 and Deno 2.9.10. Deno also checks it. Native HTTP passed with
  the previously documented Deno warning on deliberate disconnect.
- Full strict suites passed 157/157 on Node 18.20.8, 20.20.2, 22.24.0 and
  24.22.3. The retention and slow-reader probes passed on each. The
  installed API guide's Node handler was copied into a loopback server
  with synthetic Page outcomes on all four versions. Verified escaped
  success, synchronous throw producing 500, rejected root closing the
  connection, disconnected fallback followed by late rejection with
  zero recovery calls, and a successful subsequent request.
- Using the locked production benchmark on Node 24.22.3, ten alternating
  pairs measured medians of 6,018.5 pages/s for the installed alpha.8 and
  6,036.5 for the correction. Three fresh comparison runs measured 4,477,
  5,349 and 5,797 pages/s for lume-ssr, each with 17,757 bytes. All five
  adapters passed the harness's normalized output check. This noisy
  shared-host synchronous table measures neither spread-heavy JSX nor
  deployed server performance.

The candidate still carries alpha.8 metadata for review. Verify any next
pre-1.0 prerelease against the registry after review. Leave tags and
publication to the maintainer.

### Independent review findings

The independent reviewer challenged checkpoint
`d3c4d7e0c0c89faa6034132ba06ee6fde092afb1` with a separate packed install.

- **Large mapped lists.** The existing automatic runtime spread each array
  into one argument per child. The reviewer reproduced a RangeError at
  130,000 children and a rejected last child left unobserved after the
  throw. The compiler fallback took the ordinary array path and succeeded.
  I reproduced the failure on Node 18/20/22/24 and Deno 2.9.10 with
  150,000 text entries as a tag, component and fragment. Bun 1.5.0
  handled this size before the change. Pass the array as one ordinary
  child and let `h` handle it. All three shapes now render the exact
  escaped result on all six engines. The new runtime test failed against
  d3c4d7e and checks both output and the late item's rejection. This
  removes a function argument limit. Memory still scales with the data.
- **Attribute context.** Mention [iframe srcdoc](https://html.spec.whatwg.org/multipage/iframe-embed-object.html#attr-iframe-srcdoc)
  directly in the README and API trust guidance. Quoting the outer
  attribute leaves the browser free to parse its decoded value as HTML.
  The application owns that document. No serializer or policy change.

## Alpha9 decision

**Go for a serious standalone prerelease.** Stop this development run here.
The remaining limits below do not justify another API or a stable release.
The maintainer decides when to tag or publish.

The same independent reviewer verified the corrections at
`b1035e4b5dd90cae69512b88513eeddb776cfa6d` from another packed install.
The original large-list case and rejection passed, as did 160,000-item
mixed lists and 64 concurrent readers per engine on the four Node
versions, Bun and Deno. They also exercised generic and union props,
required children and narrower tuples with strict TypeScript, the
script-free inventory flow and a Node pipeline failure *after* shell
delivery. They found no remaining material blocker. Browser runs,
benchmarks and final version metadata were checked separately by the lead.

After review, `npm view lume-ssr versions dist-tags --json` still returned
only 0.0.0 and historical 1.0.0 with latest pointing to 1.0.0. The new
compiler binding, support for standard component children and correction
to large lists justify the unused **0.1.0-alpha.9**. The package and both
lockfile version fields match. Only those files, the changelog and this
record change after b1035e4. No publication or tag.

### Verification and limits

- Node 18.20.8, 20.20.2, 22.24.0 and 24.22.3 each passed 158/158 with
  `--unhandled-rejections=strict`. The prior unidentified Node 22 count
  discrepancy did not recur here. Its cause remains unknown. Each runtime
  passed the retention probe and recorded 0 writes unread, 1 write
  (15,796 bytes) for the shell and 9 (540,620 bytes) after eight more reads.
- npm 11.19.1 on Linux x64 packed 30 files, 40,334 bytes compressed /
  120,305 unpacked, including 37,035 bytes of runtime source. The offline
  install contained only lume-ssr. No runtime or peer dependencies. The
  same toolchain packed the initial alpha.8 at 38,551 compressed bytes,
  two bytes different from the prior report, with matching unpacked size.
- Actual alpha.9 passed `scripts/check-package.mjs` with all six typed
  exports, the two bundled examples, four Node stream consumers, and
  strict TypeScript 5.9.3 production, development and classic JSX under
  both NodeNext and Bundler. The declarations were byte-identical to
  d3c4d7e, where the separate offline coexistence checker passed all 48
  compilations across React 18/19, Preact and Hono. This permits separate
  JSX providers in one project. Their node values are not interchangeable.
- `scripts/check-portability.mjs` passed actual Bun 1.5.0 and Deno 2.9.10
  ESM, native TSX, controlled streams and native HTTP. Deno again logged
  its documented legacy signal warning and the intentional disconnect.
  The installed Node guide handled success, synchronous throw, rejected
  root and disconnect on all four Node versions. The 150,000-entry TSX
  probe passed each engine. On Node 24, Bun and Deno an additional 96
  simultaneous document renders each used distinct labels and nonces.
  After shell reads the probe cancelled one quarter of the readers,
  aborted another quarter and settled work in reverse order. The other
  half delivered escaped data or recovered. No labels or nonces crossed
  requests and abandoned streams ran no late recovery.
- With Playwright Core 1.66.1, Chromium 156.0.8078.79 and Firefox
  162.0.1 each passed the HTML parsing fixture, all 18 loopback stream
  cases and the inventory search, validation and POST/303/GET flow
  with JavaScript off and on. Running a copy of `scripts/check-stream.mjs`
  inside the isolated consumer resolved the installed package. Both
  engines also parsed complete buffered and progressive documents with
  escaped text, a sandboxed static srcdoc and no remaining swap markers.
- **Performance tradeoff.** The locked table benchmark uses `h` and
  cannot measure the automatic runtime change. A separate Node 24 probe
  used `jsx` for a table, tbody and 100 indexed data entries
  rendered by a row function, and `jsxs` for a tr containing two cells.
  Each row contained the text `<Item> & ` followed by its index in a
  scoped th, and a numeric td. The output matched byte for byte (6,210
  bytes). Ten alternating pairs with 300 warmups and 1,500 measured
  pages yielded medians of 6,641 pages/s for alpha.8 and 5,616 for the
  correction. In three subsequent 12-round comparisons with 400 warmups
  and 2,400 pages, the corrected median was about 4–8% lower than alpha.8.
  Individual samples varied widely on this shared host. Keep the array
  path for correctness across engine limits. Budget for possible overhead
  on array-heavy trees. These probes do not predict server throughput.
- The existing trust contract still applies. Reserve root markup, raw HTML
  and interpreted attributes for controlled content. Progressive delivery
  needs scripts and valid marker positions. Cancellation controls output,
  while application work needs its own signal. No managed edge service,
  dedicated performance host, production security assessment or full
  accessibility audit was part of this decision.

## Alpha10 decision · 2026-12-23

The [competitive research](https://github.com/sathvikc/lume-ssr/tree/6e369fd78bba81849b907679eaf488cce59cb7ad/docs/research/competitive-roadmap)
demonstrated an eager shared server/browser template, but left the first-open
experience, repeat filters, cache authority and alternative implementations
unproven. The new [selective enhancement example](../../examples/selective-enhancement/README.md)
addresses that adoption gap while keeping the renderer independent of lume-js.
The core and all six entry points are byte-identical to alpha.9.

### Decisions

- Use native details and a GET form, with one stable display-only region.
  The neutral cached shell never represents unknown personal data as an empty
  cart. A small external loader imports the implementation only on first
  open; closing before the import resolves does not start cart data work.
  Independent review found native toggle events can coalesce a same-task
  close/reopen. The corrected loader observes open-attribute transitions,
  clears obsolete previews at the mutation checkpoint before rendering
  (not synchronously in the same task) and guards queued mutation/import
  work during pagehide.
  The same typed JSX source renders a complete server cart, a fragment, and
  a JSON-fed browser view. JSX needs its ordinary syntax transform, not a
  framework compiler.
- Keep the request lifecycle with the app. The local revision check protects
  against a response from an obsolete open/filter, abort superseded requests,
  clear private preview markup on close or authorization failure, retain
  the display on a temporary failure, and revalidate on reopen. The
  synthetic server keeps fixture selection private and cancels its
  explicit delay on observed connection close. Its public cacheable shell
  is cookie-independent; all personal data endpoints and complete cart
  pages are private/no-store and vary by Cookie. The demo is not an
  authentication or production security implementation.
- Compare the same working flow, not feature counts. The [comparison](../../bench/adoption/README.md)
  includes native DOM after JSON, native HTML fragment fetch, JAR 4.0.1 and
  HTMX 2.0.11. In both browsers the unopened carts requested only one 715 B
  Brotli loader and no data. Cold first-open JS totals (includes the loader,
  unminified native ESM): native fragment 1,941 B/3 requests, native JSON DOM
  2,057 B/3, Lume shared TSX 9,166 B/11, JAR shared TSX 13,273 B/19,
  HTMX ESM 33,409 B/3. Warm document revisits loaded all JS from the browser
  cache (no JS network asset requests), but each open fetched private data.
  The two tiny data payloads were 206/83 B JSON vs 213/88 B HTML uncompressed
  for initial/filtered rows. These loopback measurements are not minified
  bundle rankings, deployed throughput or proof of framework superiority.
- A trusted HTML fragment was the smallest browser delivery with a single
  template. Prefer that if the server already owns markup. Shared TSX is
  valuable when an existing JSON endpoint cannot change and the developer
  wants editor/type support and one template; native DOM also remains
  smaller and avoids an HTML sink. JAR can solve the same reuse problem.
  HTMX is reasonable for apps already using it. Do not introduce a generic
  islands registry, hydration, routing, signals or a duplicate fragment
  runtime to imitate these competitors. The evidence warrants a packaged
  recipe and honest guide, not a new API. Insertion of trusted markup,
  authorization, preservation of arbitrary descendants, Trusted Types,
  BFCache and production accessibility retain their explicit boundaries.

### Verified alpha.10

The version is an unused pre-1.0 prerelease; npm registry returned only
0.0.0 and historical 1.0.0 with latest at 1.0.0. No tag or publication.
Actual npm 11.21.3 pack on Node 24.24.0: 40 files, 48,991 compressed /
146,881 unpacked bytes, SHA256
`c6b8309b4ff65633236ed0565b3909da49f50c9340c529d3d6b69ccbb9f5d212`.
The extra bytes are guides and runnable source, not a new runtime/client
dependency. All 37,035 runtime source bytes and all declaration files and
exports match alpha.9. No runtime or peer dependencies.

- Both Chromium 158.0.8127.0 and Firefox 162.0.1 exercised the installed
  alpha.10 example, with five comparative workflows per browser, native
  JS-disabled form, close-before-import, escaped text and attributes,
  exact server/browser compiled-template hashes in the two shared JSX modes
  and matching parsed DOM in all modes, stable
  focus outside the replaced region, repeated filters, rapid coalesced
  close/reopen after a fictional identity change and private authority checks.
  All ten browser-mode workflows observed a server disconnect when the browser
  closed a deliberately delayed request. Browser Resource Timing samples
  and source for the exact consumer are in bench/adoption. No claims about
  arbitrary client state, managed caching, latency rankings or real accounts.
- Independent review reran all five modes in both browsers after the local
  loader correction (raw results and additional targeted probes under
  bench/adoption). The intentionally ignored-abort stale-result check, narrow
  JSON validation, private HEAD authority, failed import native fallback and
  synthetic pagehide/pageshow including queued mutations all passed. This is
  not production authentication, an account-change detector or actual BFCache
  verification.
- The initial alpha.10 runtime (unchanged in the loader correction) passed 158/158
  strict tests on Node 18.20.8, 20.20.2, 22.24.0 and 24.24.0.
  The updated pack verifier succeeded: install only lume-ssr, all six typed
  entry points, strict NodeNext/Bundler classic/automatic production/dev
  compilation, stream consumers on all four Nodes, earlier bundled examples
  and the new installed cart demo. Actual packed cart HTTP also passed
  separately on Node 18/20/22. Bun 1.5.0 and Deno 2.9.10 passed existing
  ESM, native TSX, Fetch/Streams and native HTTP fixtures. Deno emitted its
  previously documented legacy request signal warning and cancellation
  message during deliberate disconnects. Do not infer managed-edge or
  browser support beyond these tests. The corrected pack was independently
  installed and checked again on Node 24, including all six typed entries,
  the bundled HTTP/stream examples and strict TSX compiler modes.

**Next meaningful question:** whether a large or slowly produced server
fragment can stream in order with bounded buffering, backpressure and native
no-JS HTML without a new client runtime. Compare existing Web Streams recipes
and JAR's async iterable path using an actual finite inventory workload;
only add a primitive if measurable application value and composition justify
it. A feature-count driven islands implementation has no demonstrated value
from this cart experiment.

## Alpha11 decision · 2026-12-23

The [ordered report](../../examples/ordered-report/README.md) answers the
script-free async cursor question raised after alpha.10. A finite report
does not require Suspense swap scripts or an async-iterator JSX feature.
One ordinary escaped row component, fixed opening/closing HTML and a
pull-controlled native Web Stream are enough. The [comparison source and
raw evidence](../../bench/ordered-report/README.md) includes Lume buffered
array and incremental-string paths, the ordered recipe, and the actual
jsx-async-runtime 4.0.1 async-iterable entry.

### Decisions and evidence

- Keep the source's highWaterMark at zero and acquire the cursor only when
  the next row is requested. The actual no-demand fixture: buffered and
  JAR paths each produced all 16 rows before any read, ordered produced
  zero. The slow-reader sequence after its shell yielded precisely
  0/1/2/3/4 requested rows, and cancellation released before requesting
  another. Do not infer TCP or database backpressure from this alone.
  JAR 4.0.1 streams early in order but its installed writer enqueues
  independently of desiredSize; prefer whichever source contract fits
  the application.
- Use cooperative signal plus iterator return, not a blanket claim
  that stream cancellation interrupts arbitrary work. Pending cooperative
  row cancellation released once without yielding; external abort reported
  its original error. Tests also covered pre-abort, cancellation during
  synchronous acquisition, cleanup rejection, non-cooperative return
  delay, and empty/error reports. The direct JAR cancellation returned
  before the gated next() settled; its finally ran after the gate opened.
  HTTP comparisons explicitly gave every producer the app's disconnect
  signal. Independent review corrected the acquisition handshake so explicit
  cancellation inside the synchronous factory waits for the acquired
  iterator's return, and corrected buffered custom-next failure/abort
  cleanup while preserving the primary error. Exactly-once return, zero next
  after acquisition abort and secondary cleanup rejection were verified.
  Do not conflate output cancellation and DB/client cancellation.
- A fixed valid table shell and complete rows permit early native parsing,
  with no scripts, client runtime, markers or template-move machinery. The
  completion footer is emitted only after normal exhaustion. The buffered
  failure returned 500 before output; both streaming HTTP failures returned
  partial content and a failing body after 200, without the success footer.
  Preflight chose 503 before committing. Validate permission and required
  setup before headers; once output commits, the status cannot be changed.
- Identical data and HTML: all four modes generated exact byte-identical
  5,037,842-byte documents for 50,000 rows, in three rotated subprocess
  samples each (SHA256 d7bf048d4a5c347d7d8e8358a0b58b5f5a033efee8111e0b98972c21a851124e).
  Sampled heap: buffered array about 91–109 MB, buffered concat 95–108 MB,
  ordered and JAR about 13–14 MB with an immediate consuming hash sink.
  These are observed heap samples, not strict peaks or guarantees; neither
  streaming mode universally wins. Three 75 ms rows gave buffered first
  output about 225–230 ms, ordered shell about 0.2–1.1 ms and JAR about
  0.3–8.3 ms; first row near 75–80 ms. Actual three-row loopback HTTP
  first chunk was about 367 ms buffered and 7 ms streamed with a 120 ms
  delay per row.
  Browser tests with JavaScript disabled observed the valid table header
  while zero rows had been produced for both streaming modes, versus all
  four rows/marker already present when buffered. These are local source,
  HTTP and DOM observations, not deployed throughput or paint metrics.
- No new public primitive is justified: standards already provide the
  necessary pull, cancellation and encoding mechanism, and the app can
  decide preflight vs buffering and error policy. Ship a runnable narrow
  recipe and guide, not cursor/DB policy, generic streaming JSX or a
  framework surface. JAR remains a direct peer with a convenient explicit
  iterable API and comparable memory with an immediate sink. Real driver
  cancellation, browser/network buffering, proxies, managed edge platforms,
  mobile networks and production accessibility remain outside this proof.

### Verified alpha.11

Registry versions were only 0.0.0 and historical 1.0.0, latest 1.0.0;
0.1.0-alpha.11 was unused. No stable release, tag or publication.
Actual npm 11.21.3 pack, Node 24.24.0: 44 files, 54,820 compressed /
165,502 unpacked bytes, SHA256
1850dfe7a4ad84ba0cd0b206a0b242da440473bb564844cb3c608540c836362e.
The added bytes are guides and local example source. Runtime source,
all declarations, six exports and zero runtime/peer dependencies match
the independently reviewed alpha.10.

- Actual installed alpha.11 generated the four-way raw comparison, HTTP
  error/disconnect checks and all six script-free browser mode runs on
  Chromium 158.0.8127.0 and Firefox 162.0.1. Both parsed correct table
  structure, escaped the malicious-looking fixture text, preserved row
  order and showed the completion marker only on successful report
  generation. Actual browser tab closes and HTTP disconnects released
  the cancellable delayed producer before it yielded a row.
- The corrected direct Web Streams, Response, concurrent independent
  reports, cancellation and acquisition handshake passed on Node 18.20.8, 20.20.2, 22.24.0, 24.24.0,
  Bun 1.5.0 and Deno 2.9.10. Native Bun and Deno Fetch HTTP returned the
  complete report and observed cooperative cancellation on client body
  cancel (requested=1, yielded=0, released=1, aborted=1). Deno printed
  its known legacy request-signal and deliberate disconnect warning.
  This does not certify real DB cancellation or proxy delivery.
- The initial alpha.11 runtime (unchanged by the recipe correction) passed
  158/158 strict core tests on all four Node versions. The original
  pack check verified no dependencies, six typed exports, NodeNext/Bundler
  classic/prod/dev TSX, four-node stream fixtures, prior examples, the
  installed ordered report's pull/cancel and byte-equivalent complete HTTP.
  The earlier portable core ESM, native TSX, Fetch/Streams and HTTP
  fixtures passed on Bun and Deno; the initial Node HTTP recipe also passed
  on Node 18/20/22 separately. The corrected package check and complete
  Node HTTP/browser comparison were independently rerun on Node 24.

**Next meaningful question:** direct component calls currently lose type
information even though JSX call sites infer their props. A TypeScript
5.9.3 strict NodeNext and Bundler probes on the alpha.11 consumer independently
compiled all five
intentionally incorrect calls for a required-number-prop component:
renderToString(Ticket), renderToString(Ticket, {id:'wrong'}),
renderToStream(Ticket, {id:'wrong'}), htmlResponse(Ticket,
{props:{id:'wrong'}}), and h(Ticket, {id:'wrong'}). Investigate typed
overloads, non-callable/trusted-markup fallbacks, generic/default/no-prop
components, standard compiler output and mixed JSX-provider coexistence.
Do not claim TypeScript enforces the HTML trust boundary or remove
intentional custom-attribute compatibility. This is a more concrete DX
problem than adding an unproven iterable or islands API.

## Alpha.12 decision: typed direct calls

The installed reviewed alpha.11 package accepted eight deliberately invalid
calls in TS 5.9.3 strict NodeNext and Bundler: missing required props in
renderToString; a string-valued numeric prop in renderToString,
renderToStream, htmlResponse, h, jsx, jsxs and jsxDEV. JSX syntax already
checked props; the broad unknown fallback and uncorrelated factory props
did not. This is a real API usability defect rather than a new feature.

Infer the direct call's prop shape from the callable's first parameter,
require props unless an empty object is valid, intersect the prop domains
of a runtime-selected callable union without intersecting a single
component's union-valued props, and keep the non-callable
fallback for the existing value/stringification contract. Preserve the
explicit props type argument form with a separate NoInfer tuple overload.
NoInfer is a TypeScript 5.4 intrinsic; recommend the already tested 5.9.3
and verify the minimum new declaration version against the packaged
consumer. See [5.4 release notes](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-4.html)
and [Parameters utility type](https://www.typescriptlang.org/docs/handbook/utility-types.html#parameterstype).
The renderer supplies {} by default, not undefined, so a default
parameter whose shape has required fields still needs explicit props.
Factory calls construct a normalized children array; do not model that
as required caller props. Keep JSX name/children declaration namespaces
and arbitrary intrinsic attributes intact. Do not mistake erased
unknown/any values or TypeScript's generic constraint/last-overload
inference for proof of the HTML trust boundary or child arity. Generic
correlations can be expressed by specializing the component before use.

No runtime change or new public entry point: this addresses a proved
development error using declarations and executable consumer tests.

### Verified alpha.12

- Exact reviewed alpha.11 pack SHA256
  1850dfe7a4ad84ba0cd0b206a0b242da440473bb564844cb3c608540c836362e;
  the eight invalid direct calls compile under strict TS 5.9.3 in both
  resolution modes. The final consumer fixture has 26 intentional type
  errors, all rejected; executable positive calls check output, explicit
  props type arguments, async/default/no-prop functions, constrained
  generics, union-valued props, both branches of a runtime-selected
  callable union, required children, key behavior and pre-rendered data.
- TypeScript 5.4.5 and 5.9.3 packed NodeNext/Bundler production/dev/classic
  checks pass. React 18/19, Preact and Hono provider-only, plain imports
  and mixed JSX pass all 48 configurations with TS 5.9.3. Existing 158
  runtime tests pass strictly on Node 18.20.8, 20.20.2, 22.24.0 and
  24.24.0; packed streams run on all four. The final installed pack's
  runtime files match the reviewed alpha.11 byte for byte; all six public
  exports remain present and runtime/peer dependencies remain absent.
- npm 11.21.3 / Node 24.24.0 pack: 45 files, 56,384 compressed and
  170,561 unpacked bytes, SHA256
  d56866153cc4aa4bab6e8ecfba2cae39ac6ccd9411cb739a3bfc346200e49ce6.
  Registry listed only 0.0.0 and historical 1.0.0; 0.1.0-alpha.12 was unused.
  No stable release, tag or publication.

Next step should come from a concrete adopter workflow rather than an
unmeasured surface expansion. The packed cart, inventory and ordered
report already demonstrate shared templates, native form/fragment
fallbacks and script-free ordered streaming. Revisit browser or framework
interoperability when a reproducible defect or missing step in such a
workflow is identified.

### Independent alpha.12 review

The initial alpha.12 pack (SHA256 d56866153cc4aa4bab6e8ecfba2cae39ac6ccd9411cb739a3bfc346200e49ce6)
still accepted `createElement(RequiredKey, { key: 'ok' })` when a component
called `key.toUpperCase()`. Executing that exact installed package threw
because the fallback removes the key. Direct `h` and `jsx` with a key
inside their props worked; the separate automatic JSX key is not delivered.
A scalar-only children prop also compiled in direct factories and threw
when the component invoked `children.toUpperCase()` on the normalized array.

The independent correction distinguishes the fallback declaration from
`h` and rejects scalar-only children props for direct factory calls while
retaining existing array contracts, including narrower arrays. All factory
children are filtered arrays: the declarations cannot guarantee tuple
length or narrower element types, and JSX syntax retains its existing
checks. Validate narrower expectations in the component. Direct render
helpers still pass the actual props unchanged, so a scalar children prop
there remains legitimate. This is not a promise of universal soundness:
explicit unknown/any erasure, overloaded and generic callables, and
structural excess props have ordinary TypeScript limitations.

The independent strict consumer checked missing and wrong props, callable
unions, discriminated union props, whole-argument defaults, explicit wrong
generic arguments and the response option shape; ordinary invalid calls
were rejected. Six additional negative assertions and four executable
positive checks bring the direct fixture to 32 expected errors. Packed
checks pass TS 5.4.5 and 5.9.3 in NodeNext and Bundler, with classic,
production and development TSX; all 11 packaged runtime JS files remain
byte-identical to the reviewed alpha.11 pack.

Stop at the reviewed alpha.12 checkpoint until a real adopter workflow
provides a new reproducible requirement or defect. Do not expand the API
merely to chase theoretical type or framework parity.

Final corrected npm pack (45 entries): 56,710 compressed and 171,766
unpacked bytes; SHA256
1764b145bbbc095031ebd2aa29f196391bebaf2c84b7fded0c7605b005d5e168.
The final packed checks on both compiler versions include the positive
dictionary-props fallback case. The independent mixed-provider check
was run on the preceding stricter fallback declaration (before relaxing
it for index signatures); the final dedicated package checks verify the
relaxation and the required-key rejection together.


## 0.1.0: documentation and versioning

The maintainer chose ordinary 0.x milestones rather than alpha labels for the next development line. Keep the alpha.1–alpha.12 history intact. Use patches for small fixes and minor increments for significant new behavior or incompatible changes. See [SemVer](https://semver.org/#spec-item-4): major zero identifies initial development, not a guarantee of API stability. The old npm 1.0.0 release is separate history; 0.1.0 must not be mistaken for its successor in numeric version order. The maintainer decides npm tags and publication. Until then, install the local package.

The README now starts with a working JavaScript example, a real output and a complete-page example. Other guides describe a task first, then constraints where they matter. Preserve the full security document and technical evidence; internal decisions and benchmark reports remain under their existing paths. Public docs should use ordinary words, concrete actions, short paragraphs and examples, following [Google's developer writing guide](https://developers.google.com/style/tone), [Microsoft's style guide](https://learn.microsoft.com/style-guide/top-10-tips-style-voice), and [GOV.UK plain-language guidance](https://service-manual.ons.gov.uk/content/writing-for-users/plain-language). Avoid unsupported adjectives, filler promises, unexplained jargon and repetitive contrasts rather than treating words as a reliable AI detector. AGENTS.md holds the shared project instructions; CLAUDE.md imports it.

Next adopter check: use the renderer to generate a small documentation page with Markdown-rendered trusted fragments, reusable navigation, metadata and per-page links; verify a complete static output on a non-root URL. Prefer implementing this through existing h(), raw() and renderDocument() in a consumer. Extract a core improvement only if the trial demonstrates a real renderer defect or missing primitive. Lume Docs is the natural consumer.

## 0.1.1: static documentation adopter

The isolated example consumes the packed 0.1.0 renderer rather than its
source files. Three Markdown pages share a typed TSX layout; the build
handles navigation, metadata, escaped code, sanitized content, heading IDs
and validated file/fragment references at the domain root and a nested mount.
Chromium 158.0.8127.0 verified navigation and local images at both paths with
JavaScript disabled, a restrictive CSP and a 360px viewport.

Use the maintained Markdown/sanitization pipeline in the separate consumer,
not in the renderer. Keep raw HTML disabled, sanitize before treating the
result as trusted HTML, and rewrite only URL attributes against the known
source/asset manifest or explicit allowed external schemes. The sanitizer's
heading prefix avoids DOM-name collisions. Layout uses the charset and
viewport already supplied by renderDocument; adding duplicates is unnecessary.
The example lockfile covers build/test tooling, and its renderer install
must use a local pack (the old registry 1.0.0 is unrelated).

No reproducible renderer defect or missing primitive was found. A patch
milestone is enough; no runtime exports, types or dependencies changed.
A native template could render the same content but must supply its own
escaping. No comparative performance claim is made. Stop expanding SSR
until the next adopter need appears. Lume Docs can use this recipe as a
starting point, not as its entire design or a new SSR API. No tag or
publication.

Independent review caught ambiguous HTTP links such as `https:example.invalid`
that browsers can resolve relative to an HTTPS page. Require a full HTTP(S)
URL with authority, parse it without a base, and verify malformed and
entity-encoded cases. This is a recipe link-validation correction, not a
renderer defect or an observed XSS exploit.

## 0.2.0: document attributes

The 0.1.1 static docs adopter uses one typed layout, and the separate
Lume Docs 0.6.0 project uses the same four-file renderer closure for
its shared shell. Its 0.5.0 theme customization kept a wrapper for layout.
A localized site or a theme selector at the document level needs
ordinary `dir`, `data-theme` and body classes, not an extra wrapper.
The old helper accepted only lang and trusted slots; adding
`htmlAttrs: { dir: 'rtl' }` and a body class to a JavaScript call was
silently ignored, and TypeScript rejected these fields. Confirmed on
the pinned 0.1.1 source. Authors could already compose their own
complete document with `h('html', ...)` and prepend a doctype, but
doing so duplicates the useful default charset/viewport shell.

Choose two optional attribute maps, not a theme manager or a layout
system. Use the existing attribute formatter and preserve the existing
separate `lang` option; ignore the case-insensitive lang name in the
HTML map so it cannot create a duplicate. Slots remain trusted HTML,
ordinary attributes follow normal validation/escaping, and the helper
continues not to call element plugins for its shell. Other document
shapes still use ordinary composition. The
[HTML standard](https://html.spec.whatwg.org/multipage/dom.html#global-attributes)
describes lang and dir and recommends the semantic direction attribute;
[Hono's JSX guide](https://hono.dev/docs/guides/jsx) shows normal layouts
written as HTML elements with explicit metadata. No framework-specific
provider, metadata hoisting or global theme state is needed.

Evidence: a localized browser fixture verifies `lang=ar`, `dir=rtl`,
theme and class in parsed HTML with JavaScript disabled. The existing
static-docs adopter now sets a direction, theme and body class while
keeping its original trusted-content boundary, validated navigation
and CSS. Exact previous/current default output matches for sync,
async and explicit-lang cases. Cases cover invalid attribute names,
escaped inert attribute text, ignored non-string events, CSS custom
property, ARIA boolean, conflicting language, and sync/async result
parity. No changes to the hot JSX path, dependencies or exports.

Verified 159/159 strict runtime tests on Node 18.20.8, 20.20.2,
22.24.0 and 24.24.0. Actual packed local consumer: six exports,
TypeScript 5.4.5 and 5.9.3 strict NodeNext/Bundler classic, production
and development JSX; streaming fixtures across all four Nodes;
inventory and ordered-report HTTP and bundled standalone/cart fixtures.
Bun 1.5.0 and Deno 2.9.10 packed ESM/native JSX/HTTP portability passed
(the latter emitted its already documented deliberate disconnect and
request-signal warnings). Chromium 158.0.8127.0 parsed the packed
HTML fixture and the separately installed exact static-docs adopter
at both root and subpath with JS disabled, restrictive CSP for the
adopter, navigation and mobile viewport. No managed edge or physical
mobile verification. No tag/publish. A future concrete adopter should
drive any change to the renderer, for example integration of custom
layouts with document metadata and application-owned HTTP policies;
ordinary composition remains the default escape hatch.

## 0.2.1: validate Fetch metadata before rendering

A component can start asynchronous work before the response is sent.
On 0.2.0 a valid component was invoked even when the Response constructor
then rejected status 204/304/99 or an invalid status text. Cancellation
detaches the source but cannot undo arbitrary component work.

Validate metadata with the native Response constructor first, using no
body, and reject valid-but-bodyless status 204, 205 or 304 explicitly.
Reuse the normalized status, text and headers when attaching the stream.
Do not add a request argument or silently turn an HTML response into a
bodyless one. The caller knows the representation and cache policy.
Already started native promises are observed on validation failure; no
skipped component is invoked. Fetch and HTTP references and the
[Hono recipe](../../examples/fetch-hono/README.md) explain explicit HEAD
and null-body responses. This is a patch to the existing error path,
not an HTTP framework. A real Hono 5.0.5 packed consumer tests GET, HEAD,
fragment, 204, missing route, CSP and invalid response behavior. No Hono
dependency is included in the renderer.

## 0.3.0: compose document slots directly

The 0.2.1 renderer accepted only a single trusted string, SafeString or
promise in each document slot. The JavaScript expression
`renderDocument({ head: [h('title', null, 'Docs'), Promise.resolve(h('meta', { name: 'description', content: 'hello' }))] })`
produced a comma and the literal text `[object Promise]` inside head. Strict
TypeScript rejected the array; developers had to convert the list with
`renderToString` first. This matters for the Hono and static-docs adopters:
a layout owns shared tags, while individual pages can supply async metadata.

Keep the same rendering rules used for lists of trusted markup; accept
nested arrays and promise-like values for each slot. Preserve order,
synchronous output for synchronous inputs, escaping through h(), and the
default charset, viewport, document attributes and whitespace. Do not
deduplicate or implicitly move metadata: Hono's [JSX guide](https://hono.dev/docs/guides/jsx)
documents hoisting and duplicate title behavior, which is a distinct policy.
Preact's [SSR guide](https://preactjs.com/guide/v10/server-side-rendering/)
instead offers a separate async tree render. Here the existing sync/async
contract is sufficient. Native [Fetch streams](https://fetch.spec.whatwg.org/)
and the existing ordered-report recipe already address pull-controlled
delivery of complete rows. [jsx-async-runtime in Jeasx](https://www.jeasx.dev/async) streams
in document order, a different model from our eager buffered slots; this change adds no streaming policy or helper.

An independent pass also reproduced a cleanup error: a discarded custom
thenable getter could replace the original synchronous failure. Reuse the
existing native-promise cleanup instead of starting skipped lazy work.
Regressions cover nested slots, rejection identity, skipped getters and
late rejected native promises.

Verification: all 163 tests passed against the extracted package on Node
18.20.8, 20.20.2, 22.24.0 and 24.24.0. Packed Fetch tests exercise composed
head/body, progressive body markers and abort followed by a late metadata
rejection. Real Hono 5.0.5 Fetch dispatch and a local Chromium HTTP load
with JS disabled verify one escaped title, real head metadata, no injected
script and the script-free CSP. Bun and Deno binaries were not available
for this pass; no universal portability or performance claim is made.
TypeScript 5.4.5 and 5.9.3 both passed strict checks and executable
consumers for all six exports, production/development/classic JSX, under
NodeNext and Bundler resolution.


## 0.3.1: align Fetch metadata validation across runtimes

Run the 0.3.0 packed consumer on Bun 1.5.0 and Deno 2.9.10. The existing
rendering and HTTP fixtures passed on both. Adding explicit metadata probes
found a difference: Bun allowed status 101 and a body, as well as status
text containing LF, CR, NUL, DEL or characters outside a byte string; the
renderer started a component for those inputs. Deno rejected them. This is
an observed constructor and component-lifecycle difference, not evidence
of an HTTP wire exploit.

The [Fetch response initialization rules](https://fetch.spec.whatwg.org/#concept-response-initialize)
require status 200–599 and an empty or valid reason phrase. The
[HTTP/1.1 reason phrase grammar](https://www.rfc-editor.org/rfc/rfc9112.html#section-4)
permits tab, space, visible ASCII and legacy high bytes. Validate the
native normalized status and reason phrase before invoking application
work, in addition to the existing bodyless-status check. Keep the native
Headers processing and normalize caller-provided values only once; no new
adapter, API, dependencies or hot JSX path changes.

The expanded `check-portability.mjs` exercises all six export paths, direct
TypeScript calls and classic JSX as well as the existing two automatic JSX
modes. It also verifies metadata validation, one coercion of each value,
separate cookies, rejection cleanup and the previous nested document/stream
cases against an installed tarball. Tested Bun 1.5.0, Deno 2.9.10 (TypeScript
6.0.3), and Deno's optional no-legacy-abort mode. Deno printed the expected
intentional disconnect errors; no assertion failed. The binaries came from
pinned official npm platform packages `@oven/bun-linux-x64@1.5.0` and
`@deno/linux-x64-glibc@2.9.10`, with published SHA-512 archive integrity
verified before extraction. No runtime install scripts were run. Node
18.20.8, 20.20.2, 22.24.0 and 24.24.0 each passed all 163 source tests
and the packed stream check. The full packed consumer passed TypeScript
5.4.5 and 5.9.3 under strict NodeNext and Bundler resolution. The Hono 5.0.5
Fetch example passed with the same packaged renderer on Node 24, Bun and
Deno using synthetic requests (not a new browser test). No managed edge,
HTTP/2/3 or physical device test, and no publish or tag.

## 0.3.2: preserve boolean translation and autocorrection choices

A code sample rendered with `translate: false` lost its translation
attribute in 0.3.1. Chromium 158 reported `element.translate === true`.
An input with `autocorrect: false` inside a form with `autocorrect="on"`
also lost the attribute and reflected `input.autocorrect === true`.
The HTML Standard defines the boolean IDL setters for
[translate](https://html.spec.whatwg.org/multipage/dom.html#attr-translate)
with `yes`/`no` keywords and
[autocorrect](https://html.spec.whatwg.org/multipage/interaction.html#attr-autocorrect)
with `on`/`off` keywords, not generic boolean presence or absence.

Serialize those two boolean props with their native keywords, preserving
case-insensitive name handling, string values and null/undefined omission.
No new API, type signature or runtime dependency; other boolean and string
attributes retain their existing behavior. This does not control
`autocomplete`, translate page content or promise a particular browser's
keyboard or localization behavior. The installed browser fixture tests both
false and true settings overriding inherited defaults, plus the prior
raw-text, SVG, form and escaping checks with script execution disabled.

All 164 source tests passed on Node 18.20.8, 20.20.2, 22.24.0 and 24.24.0.
The packed browser fixture passed in Chromium 158.0.8127 and Firefox 153.0;
both expose the boolean `autocorrect` getter and return the expected states.
These are parsed DOM checks, not tests of real translation services or
keyboard suggestions. The existing 100-row five-renderer benchmark passed with equivalent
normalized output. Ten alternating before/after Lume-only measurements
(500 warmups, 4,000 measured pages per sample; Node 24.24.0, Linux x64,
shared CPU) gave medians 4,159 and 4,529.5 pages/s. The spread was large;
this is not evidence of an application speedup. The changed boolean branch
is outside the ordinary string-attribute fast path. No publishing or tags.

## 0.3.3 · Async failures, skipped work and WebKit style keys

In a packed 0.3.2 consumer, a throwing array getter after a rejected
head entry left an unhandled rejection even when the caller caught the
document error. The list used `slice` before observing its first rendered
promise. A getter could also return a new promise before a later getter
threw. Keep the partial snapshot so cleanup can observe both, plus native
promises in the unread tail. Reject the list with the original getter
error. Preserve input order, skip holes and finish reading the list before
running the remaining callbacks. The progressive case now recovers with
escaped text while an independent sibling still delivers its result.

A pre-aborted response also started a skipped lazy thenable. A throwing
`then` getter could replace a stream option error. Use the existing
native-promise cleanup for these paths and unused fallbacks. Skip rendered
SafeStrings to avoid a failed native promise check on each discarded
element. Cancellation still leaves already running application work under
the caller's control.

A four-line article with 20px line height, vertical `-webkit-box` and a
two-line clamp measured 80px on 0.3.2 in Chromium 143.0.7499.0. The browser
ignored the generated `webkit-line-clamp` and `webkit-box-orient` properties.
With literal dashed keys it measured 40px and both CSSOM spellings reflected
the clamp. Add the leading dash for `Webkit` and `webkit` before an uppercase
letter in style objects only. The packed fixture now measures 40px with
JavaScript disabled. Dashed names, custom property case, escaping and the
public camelToKebab helper keep their previous behavior.

All four new regressions failed on the original branch. All 168 tests
passed with strict unhandled rejections on Node 18.20.8, 20.20.2,
22.24.0 and 24.24.0. The V8 retention probe passed on Node 24. The
five-renderer benchmark produced equivalent normalized HTML. Packed
local checks covered Chromium, Bun 1.5.0 and Deno 2.9.10 native HTTP
and TSX, and synthetic Hono 5.0.5 Fetch dispatch on Node 24, Bun and
Deno. Deno reported its expected disconnect errors and legacy signal
warning. No new dependencies, API changes, managed edge tests or
Firefox run in this pass.
The installed consumer also passed strict TypeScript 5.9.3 with NodeNext
and Bundler resolution across all six exports and three JSX modes, plus
the packed stream checks on all four Node versions.

## 0.3.4 · A real SQLite list adopter

The earlier ordered report verifies an application-owned, pull-controlled
synthetic cursor. This example addresses a different choice: buffering a
small database-backed list with independent row detail work, stable order
and a known row-level missing record. It uses only Node's built-in SQLite
driver and HTTP server, with a temporary file seeded with synthetic data.
The renderer stays unchanged and its Node 18 support is unaffected. The
example requires Node 22.13+; it is deliberately an application recipe,
not a database integration API.

On a GET, one read-only connection performs a bounded parameterized
ordered list query, then four detail queries via async row components
when no filter is supplied. One detail is absent and displays a safe
fallback; quantity zero is preserved. The first detail deliberately
waits longer, yet remains first in the HTML. All started tasks settle
before the handle closes; unexpected failure is a buffered HTTP error,
not a new status after headers. HEAD and invalid request parameters do
not open a request handle. A native GET form and scoped row/column
headers need no client scripts.

The actual local socket tests disconnect before all detail queries and
again after the three faster details have finished: zero and three
detail queries respectively, the slow outstanding query never starts,
the request handle closes, and a later request still succeeds. These
are cancellation of application waits and cleanup boundaries, not
interruption of a synchronous SQLite statement. No production storage,
authorization, database performance or managed runtime behavior is
claimed. The query-per-item pattern is intentionally bounded; favor
joins/batch queries when appropriate.

The HTTP verifier passed on Node 22.24.0 and 24.24.0. Chromium
143.0.7499.0 verified the installed example at a 320px viewport with
JavaScript disabled, including native form navigation, literal escaped
markup, row headers and the missing-stock fallback. No outside requests
were made. The existing 168 core tests passed with strict unhandled
rejections; the installed package retained all six typed exports and
existing consumer checks. No actual unexpected SQL exception was injected.


## Release readiness · 0.3.4 (December 24, 2026)

The public [npm registry](https://registry.npmjs.org/lume-ssr) currently lists
0.0.0 and 1.0.0, with `latest` pointing to 1.0.0. That older release
exports four untyped entry points and has no `jsx-runtime` or
`jsx-dev-runtime` export. Installing it does not exercise this branch.
The current unpublished 0.3.4 package is MIT-licensed, ESM-only, declares
Node 18+, has six typed entry points and no runtime dependencies. SQLite
is only an example and needs Node 22.13+; other example and benchmark
tooling remains separate. A clean tarball consumer is the supported way
to try this branch today (see the README). For a reproducible checkout,
record the reviewed commit before packing; the branch can move.

The published 1.0.0 version is numerically newer than these 0.x versions.
A release under a separate dist-tag such as `next` is the least surprising
option if the maintainer wants to keep that historical default. Consumers
would explicitly select the chosen tag or an exact 0.x version after
publication. Existing consumers on a 1.x dependency range will not
upgrade to 0.x via that range. The maintainer must decide whether to
retain or intentionally change `latest`; neither a plain install nor
an update is proof that the new branch is being used. npm's
[dist-tag](https://docs.npmjs.com/cli/dist-tag/) and
[publish](https://docs.npmjs.com/cli/publish/) reference document the
tag selection and immutable package name/version pairs. The [npm 11
changelog](https://docs.npmjs.com/cli/v11/using-npm/changelog/) also notes
that the CLI rejects an implicit `latest` tag when an existing higher
version is present. An explicit release tag is required here. The registry
observation is a dated snapshot; check it again before a release.

The checked-in CI workflow runs `node --test` on Node 18/20/22 for pushes
to main and pull requests. It does not run for a branch-only push, does
not test Node 24, and does not publish. The local multi-runtime and packed
consumer checks documented above are separate evidence, not a passing
branch CI run. Before manually releasing, the maintainer should:

1. Confirm the reviewed branch commit, package/lockfile version and that
   the intended version is absent from the registry; choose the dist-tag.
2. Run the source tests on supported Node versions, plus the installed
   package check (`node scripts/check-package.mjs /path/to/tsc`) and
   relevant runtime fixtures in `docs/portability.md`. Inspect `npm pack
   --json` and the installed package, not just the working tree.
3. Check the registry again and explicitly choose the intended tag at
   the time of publishing. After publishing, check the tag and exact
   version independently, then use a fresh consumer to verify the
   expected installed version and exports. No tagging, publication,
   deprecation or registry updates were performed for this readiness
   check.

The final 0.3.4 documentation-only package was packed with Node 24.24.0
and npm 11.21.3, installed offline in a fresh ESM directory, and checked
for its exact installed version, license, Node engine, all six imports
and corresponding declaration paths, and the README greeting. The
lockfile contained only the consumer and lume-ssr. All 48 packed files
matched the installed bytes. Compared with the previous reviewed 0.3.4
package, only README.md changed within the tarball. No runtime/test
changes or artificial version increment were needed; this pass did not
rerun the previous full runtime matrix or publish anything.

## 0.3.4 · Inline SVG and MathML adopter

A small report shows what the standalone renderer can already do without
a client runtime. The [example](../../examples/foreign-content/README.md)
uses typed JSX for an icon, an SVG chart with names and an equivalent
table, a MathML fraction, and an HTML label inside SVG `foreignObject`.
It serves the complete report under a script-free policy.

The installed 0.3.4 package preserves the native attribute spellings
`viewBox`, `stroke-width` and `stop-color`. The HTML parser assigns
SVG, MathML and the nested HTML namespaces. The report also verifies
that text with angle brackets and ampersands survives as text. The
renderer does not map React-style SVG attributes or infer foreign-content
attribute value types. A deliberate baseline probe using
`displaystyle={false}`, `preserveAlpha={true}` and `strokeWidth={2}`
produced an absent attribute, an empty keyword attribute, and
`strokewidth` rather than `stroke-width`, respectively. Literal
keyword strings and native spelling produce the intended parsed
attributes. Those values follow the
[HTML parser rules](https://html.spec.whatwg.org/multipage/parsing.html#parsing-main-inforeign),
[MathML Core](https://www.w3.org/TR/mathml-core/#the-displaystyle-and-scriptlevel-attributes)
and [SVG Filter Effects](https://www.w3.org/TR/filter-effects-1/).

This is a documentation and adoption improvement, not a renderer bug
fix. Adding namespace-dependent conversions to the string renderer
would change its documented generic boolean behavior, require parent
context at a time when child markup may already be rendered, or create
a list of global exceptions. Native string props work without those
changes. No version bump, new runtime option or dependency.

All 168 existing tests passed on Node 24.24.0. The packed 0.3.4 package
was installed locally, and the independent example compiled under strict
NodeNext TypeScript 5.9.3. The actual response matched the complete
document bytes; parse5 7.3.0 checked the namespace tree, explicit
keyword attributes, text, title/description IDs, HTML table row labels,
and absence of injected elements/scripts. It also reproduced the
negative probes. parse5 and TypeScript were separate verification tools,
not package dependencies. Chromium's executable and Firefox were not
available on this computer; no visual, actual browser DOM, assistive
technology or performance claim is made.

## 0.3.4 · Local edge Worker adoption

The [edge Worker example](../../examples/edge-worker/README.md) exercises
the installed package in local workerd 2026-12-17 using Miniflare
5.20261217.1, rather than assuming that a Node Fetch mock establishes edge
portability. esbuild 0.28.2 bundles typed JSX and package ESM with its
browser platform option; strict TypeScript 5.9.3 checks the same code.
Bundle inputs are restricted to the installed package and the two
example files, with no external imports. Both Node compatibility flags
are disabled at compatibility date 2026-12-17
([Cloudflare flags](https://developers.cloudflare.com/workers/configuration/compatibility-flags/#nodejs-compatibility)).
No cloud account or deployment is involved.

The actual loopback tests checked escaped request-local form data,
content type, status, script-free CSP, concurrent progressive shells
before their resolved templates, fresh matching nonces, and request
isolation. Controlled native Stream probes within workerd checked
cancel, late failure, exact abort reason and buffered recovery. On the
loopback client a deliberate disconnect rejected the reader with
AbortError, and a subsequent request succeeded. The incoming signal
exists, but the server-side abort event was not observed in the local
logs; there is no claim of server-side cleanup or hosted-runtime
disconnect behavior. No browser swap, performance or edge deployment
test is claimed.

All 168 existing tests passed on Node 24.24.0. The workerd example is
checkout-only and uses pinned verification tools in a separate consumer.
There is no runtime dependency, API, type or version change; the example
addresses a concrete deployment style rather than adding a platform
adapter to the universal renderer.

## Documentation website adoption (0.3.4, documentation-only)

Decision: build the real Lume-SSR site in this repository with Lume Docs,
rather than extending the older migration fixture. Keep the renderer
independent. The four public guides and changelog remain authoritative
where they are; the site copies only that explicit list into generated
build input. The landing, onboarding, safety, examples and FAQ belong to
the site. Security and source examples are linked, not copied into pages.

The generator is the unpublished Lume Docs 0.21.0 exact revision
`46565750261117ff8d3267f98f3086e44ce87618`. Install or run it separately;
see [site build instructions](../../site/README.md). This pins source and
allows the dependency graph from its checked-in lock to be reproduced.
The site uses local body search and the default accessible reading layout
with its own color tokens. There is no hosting workflow or required
runtime dependency, no generated output in Git and no package version
change for documentation-only work.

Checks on December 24, 2026 (Node 24.24.0, Linux):

- Installed the freshly packed generator (0.21.0; SHA-512
  `2bc2e0a672295de39530164a870d71fcb7a5865ed31736e32f55c7e6bd78eaf7753790c5bae27ed6288897bb68109ef56b528222d8d1ca2ed3c3cb33ccfa832c`)
  in a separate consumer. CLI check and build passed for both `/` and
  `/lume-ssr/`: 11 documentation pages, one theme asset.
- At each base, the HTML audit covered 13 HTML files (including search and
  404), 447 local links/assets, 194 fragments, zero duplicate IDs, and
  no scripts on ordinary pages. Actual loopback preview passed GET and
  HEAD for 17 generated files/routes and returned 404 for a missing URL.
  The browser executable was unavailable; this is HTTP/HTML evidence,
  not a visual, mobile, browser search or accessibility test.
- The installed 0.3.4 package ran the new JS snippets and strict TSX
  compiled with TypeScript 5.9.3. The Fetch handler returned the asserted
  200 status and body. All 168 runtime tests passed. Pack lists have the
  same 48 paths, only README changed; no site files or dependencies
  added. No release tag, deployment or npm publication was performed.

The generated site is deliberately not a live demonstration of backend
examples or edge hosting. Existing runtime evidence and its version
limits remain in the canonical guides. The next adopter review should
check the site in a real browser, including mobile layout, search and the
light/dark palette; then maintainers can choose hosting independently.

### Documentation layout review (2026-12-24)

**Decision:** Use the entry-point, reference and contributor-writing patterns from Lume.js at `d1cb63c7f87ffd583a1b8b721a8ca17cc2271cfd` (2.8.0). Keep one example and its output near the top of the README; use focused reference pages; preserve the old API bookmarks; and keep contributor rules in AGENTS.md, with CLAUDE.md importing it.

**Reasoning:** The previous README was 840 words, and the API reference was 3,680. Readers should not have to work through installation variants, runtime qualifications and internal evidence before finding the first useful example. The revised README is 353 words and the API overview is 288. Precise behavior remains in the four reference pages, historical decisions and benchmark records. The new pages and the docs index are included in the package.

**Alternatives considered:** Keep the monolithic reference with only a table of contents; duplicate a short website-only API guide. Both leave a heavy page or competing documentation copies. The split keeps each contract in one authoritative page and old heading bookmarks link there.

**Tradeoff:** Old API bookmarks now land on a short linked entry rather than the full contract. The package gains five Markdown files; version, source, declarations, exports and dependencies remain unchanged. The example pages show measured Fetch handler results and verified foreign-content report values. Browser screenshots could not be captured in this environment; use the documented local browser steps. No screenshots or visual claims were fabricated.

Verification with Node 24.24.0: 168 tests passed; all original 48 pack paths remained and five documentation paths were added. All runtime and type files matched byte-for-byte, and package metadata changed only in the documentation allowlist. The actual pinned installed Lume Docs CLI checked and built both URL bases: 15 documentation pages, 17 HTML files, 688 local references, 283 fragments and 21 GET/HEAD byte checks plus 404 per base. No deployment, publication or runtime version increment.

## Express over native Node HTTP (0.3.4, example-only)

**Decision:** Add a separate [Express example](../../examples/express-http/README.md) with a real HTTP server, typed JSX and a shared support-queue page for buffered and progressive output. Use Express 5.3.0 (its current release at the verification date), TypeScript 5.9.3 and the installed local SSR tarball. Express owns routing/status/headers, and a small application-owned reader is the boundary between renderer web streams and Node's response. No new public adapter/API, runtime dependency or version change.

**Reasoning:** The prior Hono Fetch test does not exercise a Node ServerResponse handler. Express already handles ordinary buffered string responses. For streaming, preflight a first read before setting headers, await drain under backpressure, forward close to a request abort signal, and let the framework terminate a partial response on late failure. A direct native pipeline against a deliberately rejected first shell actually marked the response destroyed before any headers were sent, leaving no 500 to send. The controlled adapter returned a clean 500 in the same class of first-shell failure; its error after headers still properly terminated the response. The request's own data work cooperates with the signal; there is no claim to cancel arbitrary promises or guarantee proxies flush chunks.

**Verification:** Node 24.24.0, actual loopback HTTP using the independent example lock, strict NodeNext TSX with the installed 0.3.4 renderer. Exact escaped buffered output; explicit HEAD without component/data work; invalid queue 400, empty 204, missing 404; controlled concurrent shell-before-data and independent matching nonces; 256 KiB swap received intact; clean pre-shell 500 canceled a pending load; safe boundary recovery; late unhandled recovery rejected the already-200 client body; actual client cancellation propagated to the server signal and canceled the data wait; subsequent request succeeded. Native pipeline control observed destroyed response with headers unsent. The runtime dependency audit of the example lock reported zero advisories on December 24, 2026; this is not a permanent security guarantee.

A separate verification gap surfaced after the recent documentation split: the exact prior branch failed `scripts/check-package.mjs` with “Unexpected package contents” because its explicitly audited allowlist still omitted the five new Markdown paths. Updated the allowlist, retaining strict rejection of other unexpected files. The repaired installed-package verification passed all six typed exports, NodeNext and Bundler resolution, production/development/classic JSX, bundled application examples and stream checks. All 168 core tests passed. No browser screenshots, browser swaps, performance comparison, hosted deployment or actual user data were involved. The new example remains checkout-only; no framework dependency or example build output is shipped in the renderer.

## 0.3.5 · Escape long text with sparse entities

**Decision:** Retain the clean-string fast path and the code-unit scan for short or dense text. For long values with sparse entities, use native span searching; a cluster of entities switches the remainder to the original scan. The five entity spellings, SafeString and trusted-root boundaries are unchanged. No new export, dependency, plugin or option.

**Reasoning:** A 100 KiB fictional article with sparse entities spent most of the non-inlined diagnostic profile in the escape routine (547 of 869 samples). The simple whole-string native replacement was rejected because it slowed dense text in development. The bounded hybrid passed a frozen two-process gate, with identical HTML bytes on twelve workloads. Sparse articles used 73–75% less time and Unicode articles 49–51% less. The dense test and actual installed inventory handler instead measured 7–12% slower; the existing 100-row hot-path test's median throughput was 4% lower. The shared-host baseline-vs-itself control varied by up to about 18%; the progressive response switched direction. These are observations of a targeted workload tradeoff, not claims that all normal pages are unaffected or improved.

**Verification:** [Reproducible measurements](../../bench/escape-cost/README.md), packed 0.3.4 baseline versus frozen candidate, exact byte receipts, two final paired processes, independent output oracle covering every UTF-16 code unit and 200 seeded inputs, 170 core tests. Actual installed consumer verifier passed all six typed exports, classic/automatic production and development TSX, NodeNext/Bundler and packaged application examples. Both actual local documentation builds passed (15 pages, 17 HTML files, 690 local links/assets, 285 fragments, 21 GET/HEAD byte checks and 404 on each mount). Node 24.24.0 on a shared Linux host only; no universal benchmark, production deployment or browser claim.

## 0.3.6 · Native HTML attribute keywords

**Decision:** Add boolean writing suggestions to the existing explicit-keyword handling and widen four intrinsic JSX attribute declarations to accept native HTML keyword literals. No new API, dependency, browser runtime or changes to the trust boundary.

**Reasoning:** The parsed HTML of the installed 0.3.5 package omitted explicit writing-suggestions false values, which the HTML specification defines differently from an absent value. A strict JSX fixture also rejected seven attributes that were already faithfully serialized at runtime. Keeping HTML's actual keywords makes the typed and untyped paths consistent without importing DOM types or React conventions.

**Verification:** [Frozen parser probe](../../bench/html-conformance/README.md) using actual installed packages and parse5 8.0.0. The four expected writing-suggestions values passed on 0.3.6 and failed on 0.3.5. All other controls passed on both, including exact resolved stream bytes and buffered equivalence, quote and nested element text boundaries, HTML/SVG/MathML namespaces and void handling. All 171 core tests and the packed consumer's six typed exports, NodeNext/Bundler, production/development/classic TSX and existing packed application examples passed. A single shared-host 100-row benchmark measured 5,489 versus 6,322 ops/s, both 17,757 bytes; competing renderers also varied widely, so this is not evidence of a speed improvement. The actual local Lume Docs site passed both mounts (15 documentation pages, 17 HTML files, 692 links/assets, 287 fragments, 21 GET/HEAD byte checks and a 404 each). No claim about browser writing-suggestions support, availability or security beyond the existing contract.

### Independent review correction (0.3.6, evidence only)

The original frozen probe accidentally passed `{mode:'resolved'}` as component props rather than the stream option. Its fixture had no Suspense boundary, so default and resolved mode produced the same bytes. The corrected probe retains the original parser inputs and uses `renderToStream(make, {}, { progressive: false })`. A new Suspense control distinguishes resolved output (exactly `<main><p>final &amp; value</p></main>`) from default progressive output containing the fallback, swap script and final content. Actual installed 0.3.5 and 0.3.6 packages both passed these controls and every other unchanged parser assertion. Only 0.3.5 failed the final writing-suggestions attribute comparison. The specification interprets the old bare attribute as true already; the explicit true keyword is serialization normalization, whereas false versus absent is the substantive semantic fix.

The strict TypeScript 5.9.3 fixture still reports seven errors on 0.3.5 and compiles on 0.3.6, with four additional negative assertions (invalid hidden, draggable, spellcheck and contenteditable keywords) enforced by the packed consumer. The canonical lowercase keyword unions are not exhaustive case-insensitive HTML strings; existing code that reads these values as booleans may need a type guard. No runtime, type declaration, dependency or version change in this correction.


## Express compression (0.3.6, example-only)

**Decision:** Extend the existing Express adopter example with optional default and explicit-flush compression modes, leaving compression off by default. Pin compression 1.8.2 and its types in the example's independent lock. Do not add a renderer dependency, public adapter, API option or version increment.

**Reasoning:** An application can correctly stream a shell while a downstream codec has emitted only gzip framing. The real incremental HTTP reader observed this with the small fixture under default compression, even though the data promise remained unresolved for another 200 ms. Calling the middleware's flush after each chunk made decoded shell HTML available before releasing the data gate. The same renderer and route produced equivalent decoded HTML; flushing increased compressed body size by about 14–15% in four runs of this particular fixture. A reverse proxy can still independently buffer; there is no proxy binary or browser verification in this test.

**Verification:** Node 24.24.0, actual installed local SSR 0.3.6, strict TSX, Express 5.3.0, compression 1.8.2, all 86 locked example dependency versions checked. Incremental gzip decode plus independent final gunzip proved matching content, fresh CSP nonces, correct status and relevant headers. Flushed gzip passed a 256 KiB seeded replacement with a paused client reader, safe late recovery, fatal late body rejection with prior 200, actual disconnect cancellation, pre-shell 500 and HEAD without rendering. Original direct HTTP verifier and all 171 core tests passed; actual packed-package checks passed all six typed exports and bundled examples. The local site passed both mounts (15 pages, 17 HTML files, 692 links/assets, 287 fragments, 21 GET/HEAD byte checks plus 404 each). The paused-reader check demonstrates integrity, not a memory bound or observed operating-system backpressure. No production latency, browser paint, proxy, HTTP/2, Brotli, deployment or general compression efficiency claim.


### Independent review correction (example test only)

The original `Vary` assertion accepted a single `Accept-Encoding` value but incorrectly rejected valid comma-separated values because of an escaped regex. The replacement matches a whole token, ignores case and trims optional whitespace; regression cases cover different positions and spacing, and reject similar but unrelated token names. The independent reviewer also measured 562 bytes for default gzip and 649 bytes with flushing (896 decoded), a 15.5% increase for that additional sample. After the assertion correction both actual HTTP verifiers passed again, including all six positive and six negative matcher cases; that run measured 564 bytes without flush and 640 with flush (896 decoded). The previous four-run range remains as recorded. No runtime, version or dependency change.

## 0.3.7 · Guard unusable progressive swap targets

**Decision:** During normal JSX composition in the synchronous registration window, refuse a registered Suspense marker in select, option, optgroup, textarea, title, script, style, template, iframe, xmp, noembed, noframes, noscript or plaintext contents. A synchronous composition throws before the shell; an async joined child rejects the first body read. Use resolved mode, a normal awaited child, or put Suspense in a valid flow container around the whole control with a non-editable fallback. No new public API, runtime dependency, global parser or namespace inference.

**Reasoning:** Independent parse5 8.0.0 parsing of the installed 0.3.6 output found that all fourteen fixtures generated a swap without a live marker. In a select the marker vanished; raw-text and RCDATA contexts parsed it as text; template was inert. The ownerless script cannot restore content. Automatically buffering a boundary after eager child evaluation would need to unwind registration, nested fallback ownership, demand-gated recovery and cancellation, and could silently delay an entire response. The targeted refusal preserves existing explicit buffered semantics and makes the misuse observable. It does not cover arbitrary raw markup, asynchronous construction after registration, table/p/foreign-content insertion modes or all browser-specific select behavior. The native form example keeps editable nodes outside a delayed status replacement instead of claiming DOM swaps preserve focus or values.

**Verification:** Both actual installed versions passed resolved and whole-select controls; the baseline emitted all fourteen unusable markers and the candidate rejected them before output. All 176 core tests passed (including mixed-case tags, joined async children, ordinary promises and synchronous Suspense, escaped marker-looking data and trusted whole-element markup). The actual strict TypeScript 5.9.3 Express 5.3.0 example with 88 exact locked dependency versions passed native form HTTP checks: early complete form, separate late status and matching CSP nonce, escaped multiline note and repeated topic values in POST, 400 invalid/duplicate choices, 413 body cap, bodyless HEAD and script-free buffered view. Both existing direct HTTP and compression verifiers passed. All six actual installed packed exports and bundled consumer checks passed. A local Chromium launch with its normal sandbox enabled was unavailable because its executable was missing; parser/HTTP results do not establish live browser interaction or focus preservation.

**Performance:** No output change for supported paths. The existing paired 100-row synchronous benchmark measured median 5,841.5 versus 6,106 pages/s in the final run. The progressive 100-row fixture emitted exactly 7,442 identical bytes. An initial guard measured 11–18% lower median throughput on two paired runs; the final guard skips strings too short to contain a marker, avoids normalizing common short tag names and reuses the async determination. The final source trial measured 5,122.5 versus 5,212.5 responses/s, and the actual final packed trial measured 5,615.5 versus 4,656 (17% lower). Baseline-vs-itself controls measured 4,909.5 versus 4,928.5 for the same module and 5,106.5 versus 4,714.5 for independent copies; individual pairs varied widely. These short shared-host samples are not a speed improvement, and a meaningful streaming cost cannot be ruled out. The safety and developer-facing failure behavior justify the small guard; further performance claims need controlled repeated measurements.

The static site uses an immutable reference for its external examples. Updated the stale reference to the actual 0.3.7 source commit so both the compression and new form anchors resolve to their real content. Both local mounts passed 15 pages, 17 HTML files, 697 links/assets, 292 fragments, 21 GET/HEAD byte checks and a 404 each. No publication, deployment, browser screenshot, tag or production performance claim.

### Follow-up · Measure the guard without changing 0.3.7

**Decision:** Retain the exact renderer. [Frozen eight-workload benchmark and raw evidence](../../bench/guard-cost/README.md) compared installed 0.3.6/0.3.7, same- and duplicate-module A/A, repeated and reversed 12-pair comparisons, and two installed prototypes. Every workload had identical complete output; cancellation and abort identity passed. Boundary-first wall throughput changed +3.0% initially, +4.5% in a 12-pair repeat and -14.6% with module order reversed. Duplicate-module A/A also varied; the prior slowdown remains an observation, not a stable estimate. CPU sampling identified h() and marker activation as the major renderer attributions, not a separately sampled guard hotspot (inlining prevents strong attribution). Skipping the regex for short resolved async content and reducing the void-tag predicate to one lookup did not deliver a reliable win; both were reverted rather than claim a speedup or risk worsening joined promises. No allocation or production speed claim. Node 24.24.0 only; no local Bun/Deno.

**Verification:** 176 core tests, actual installed parse5 probe (all fourteen unusable markers reproduced on 0.3.6, all rejected on 0.3.7; resolved/whole-control alternatives passed both), strict TSX with all 88 exact locked example dependency versions, original direct HTTP, gzip and native form verifiers, and all six packed exports and bundled consumer checks passed. No renderer, declaration, runtime dependency, package version, shipped documentation or site change. The before/after npm tarballs are byte-identical (SHA-256 456e83005d27ac2f2b89073be16c62e883643a9c7f78e747d8c974585874ae0d).

## 0.3.8 · Stop before consuming unused lazy results

**Decision:** Recheck the abort signal immediately after synchronous root evaluation, before resolving the returned markup; in registered progressive recovery, check whether its callback stopped the stream before rendering the returned child. Observe already-started native promises without starting lazy thenables or reading skipped array getters. Do not change how a normal return is rendered, how synchronous component throws reach the caller, or when unregistered buffered recovery runs.

**Reasoning:** Query builders can return lazy thenables (for example [PrismaPromise](https://www.prisma.io/docs/orm/v7/reference/prisma-client-reference)), so observing an already-aborted body is not enough if the renderer has just started a query unnecessarily. The actual installed 0.3.7 fixture had two unwanted SQLite reads: one after a root callback synchronously aborted its signal, and one after a registered recovery synchronously aborted before returning its lazy result. It still reported the correct abort reason to the consumer. The same frozen typed HTTP fixture on 0.3.8 skipped both reads and both then-getter accesses. The renderer still cannot stop code or SQL statements that have already started, nor a callback that starts work before returning. The SQLite wrapper is a counted local example of a lazy thenable, not a Prisma or database-driver cancellation claim.

**Verification:** Node 24.24.0; strict TypeScript 5.9.3 with all 88 locked example dependency versions. The fixture verified actual loopback HEAD without reads, ordinary lazy query, matched CSP nonce on shell and recovery, fixture-owned 503 before output, previously-200 body failure after late abort, successful recovery, real client disconnect and healthy follow-up. All 180 core tests passed under strict unhandled-rejection handling, including skipped array getters, already-started promise observation, root abort in both modes, abandoned boundary recovery, synchronous reader cancellation during recovery and ordinary lazy output. All three prior HTTP verifiers, the 14-context parser test, all six installed package exports and bundled consumer checks passed. All eight frozen supported guard-cost workload byte digests remained identical versus 0.3.7; no timing claim. Packed 0.3.8 tarball SHA-256 1543a79c9318a175f7631991bd9462ccceca05d34036e2b78d7d73dafca859de. No new API, dependency or declaration change. No browser, publication or production deployment.

### Real reverse proxy and RFC 10036 (0.3.8, example-only)

**Decision:** Keep the renderer unchanged and document actual proxy behavior in the [Caddy adopter guide](../../examples/express-http/proxy.md). Reuse the existing raw/incrementally decoded HTTP test client rather than duplicate it. Applications can opt into RFC 10036 `Incremental: ?1` with ordinary response headers; do not set it automatically, because a supporting intermediary may explicitly refuse incremental forwarding.

**Verification:** The official Caddy 2.11.9 Linux amd64 archive matched its release metadata SHA-256 5b8cb7faf8726a2028ad96a66e54e6e81e8f361bc6175e5d22bbd997cc5177fb, and the binary reported that version. The fixture validates and independently inspects the adapted local config (seven reverse proxies; three negative flush intervals, three 1 MiB buffers, one named Proxy-Status deployment). In three final runs, direct/default/explicit low-latency identity responses produced a decoded shell before data. A response buffer withheld even headers despite the origin already emitting a complete shell. Negative proxy flush could not undo default origin gzip (headers and coded bytes, no decoded shell during a held 200 ms observation); explicit origin gzip flushing enabled early decoding, but the proxy's response buffer still withheld it. All seven completed documents were 896 decoded bytes and identical modulo fresh nonce. Final sampled gzip body bytes were 563–567, 644–647 and 639–644 respectively for default origin gzip, flushed origin gzip and flushed origin gzip through buffering; nonce differences vary sizes. These are not universal timing or compression ratios.

The actual default proxy preserved an opted-in `Incremental: ?1` and delivered the shell early. Configured response buffering returned 501 instead of partial or silently buffered HTML, and canceled the cooperative origin load. A named proxy emitted `lume-fixture;error=incremental_refused`; the unnamed proxy omitted Proxy-Status. The renderer's ordinary default response has no Incremental field. The test checks clean pre-shell 500, safe late recovery, already-200 fatal body failure, matching CSP nonce, HEAD without render and a 256 KiB gzip replacement. Direct, default-proxy and explicit negative-flush client disconnects all reached the origin abort signal with identical cancellation reason in this pinned HTTP/1.1 test. The generic Caddy docs describe different negative-flush cancellation behavior; v2.11.9's actual HTTP transport source retains the cloned request context, so do not assume cancellation semantics from a flush flag or this local fixture alone.

All 180 strict core tests, actual installed parser (fourteen guarded contexts), four prior HTTP verifiers, all six packed exports and bundled consumer checks, strict TSX with 88 exact locked example dependency versions, and all eight prior frozen output digests passed. The 53-path pack differs only in the new API guide link (SHA-256 4d5e5c860f79001cbd20fe54bf0d19cc59349a61df1552af296685a232c316c7). No renderer, declaration, dependency, version, browser, published release, hosted proxy, HTTP/2/3 or deployment. Caddy itself is a supplied local test executable, not a package dependency.

### Actual browser captures (0.3.8, examples only)

**Decision:** Add a small [visual gallery](../../examples/screenshots/README.md) of real output, not mock-ups. In the original 320px Express form, the Note label aligned near the bottom of its textarea and the Topics label wrapped away from its select. Grouping each native field and using a local stylesheet fixes that without changing the renderer or adding client code. The form route permits its own CSS; report CSP is unchanged.

**Verification:** Installed 0.3.8 with the pinned Express/TypeScript example; actual Chrome for Testing 156.0.8078.4 with its sandbox enabled and Playwright 1.64.1. Eight unedited PNGs record deterministic held/released data, actual native form editing, same nodes/values/focus after the status swap, native inventory search and 422/303 POST, two then four ordered rows without JavaScript, lazy cart and its no-script fallback, and actual SVG/MathML layout. All requests were local; the [capture manifest](../../examples/screenshots/manifest.json) records exact viewports, assertions and PNG hashes. No physical Safari or production timing claim. The gallery stays out of the npm package.

### Run the current browser stream checks (0.3.8, test-only)

**Decision:** Keep the renderer unchanged. The existing browser regression still expected progressive markers inside authored templates and select elements, even after 0.3.7 began refusing them. In the installed 0.3.8, the original harness passed its first two cases and then failed at the authored template with `net::ERR_EMPTY_RESPONSE`. The updated fixture asserts refusal before renderer output (a fixture-owned 500 response), including the fourteen guarded contexts and an asynchronously joined child. It retains the deliberately unsupported table/row/SVG examples as parser-behavior controls, not successful streaming guarantees. See the HTML Standard's [tree construction and foster parenting rules](https://html.spec.whatwg.org/multipage/parsing.html#creating-and-inserting-nodes).

**Verification:** 36 loopback browser cases using the actual installed 0.3.8, Node 24.24.0, Playwright 1.64.1 and sandboxed Chrome for Testing 156.0.8078.4. Parent-first and child-first fallback retirement, asynchronous recovery while an independent sibling settles, a failed parent retaining a still-live fallback child, and edited input identity/value/focus outside the replaced region all passed. Confirmed correct nonce policies, actual CSP refusals, disabled scripts with fallback left visible, correct buffered output, and reader cancellation on disconnect. A fallback swap replaces its nodes; this is not a claim that editing within a fallback is preserved. No external browser requests, physical Safari, Firefox re-run or production claim. 180 strict core tests passed. No runtime, version or packaged output change.

Reproduce with an installed package and separately supplied browser tools, after the Express fixture setup in [the capture guide](../../examples/screenshots/README.md):

```sh
cp scripts/check-stream.mjs examples/express-http/build/check-stream.mjs
node --unhandled-rejections=strict examples/express-http/build/check-stream.mjs /absolute/path/playwright/index.mjs /absolute/path/chrome-headless-shell
```

### Put boundaries inside stable structural parents (0.3.8, documentation and tests)

**Decision:** Keep the renderer and the existing fourteen context guards. Do not add a string scan that forbids an entire table or SVG/MathML subtree: it would reject valid flow markup inside table cells or HTML integration points. The browser's [table foster parenting](https://html.spec.whatwg.org/multipage/parsing.html#creating-and-inserting-nodes), [paragraph content model](https://html.spec.whatwg.org/multipage/grouping-content.html#the-p-element) and [foreign-content rules](https://html.spec.whatwg.org/multipage/parsing.html#parsing-main-inforeign) determine the actual tree. Use stable cells, list items and ordinary HTML containers around whole paragraphs/charts/equations.

**Evidence:** The actual installed 0.3.8 typed [dashboard fixture](../../examples/foreign-content/streamed.tsx) has nine boundary locations. On sandboxed Chrome for Testing 156.0.8078.4 with Playwright 1.64.1, the four regions backed by the second data promise completed visibly while the first five were held. The final recursive DOM (node namespaces, names, attributes and text) matched the fully synchronous resolved and JavaScript-disabled buffered DOM exactly. Both a blocked CSP and a browser with scripts disabled retained the nine fallbacks; neither is a successful progressive rendering mode. The normal HTML child inside SVG foreignObject and MathML annotation-xml was in the HTML namespace; whole chart/equation swaps preserved native SVG/MathML namespaces. These fixtures check parsed structure, not layout or accessibility of every integration point. Deliberately unsupported direct paragraph and MathML controls moved resolved data out of the intended parent, including an HTML-namespace mn outside the math element; a direct list swap had an invalid temporary div despite a correct final li. The buffered controls preserved all desired structure. No full HTML validator or new runtime behavior.

**Verification:** Actual clean consumer with installed 0.3.8, strict TypeScript 5.9.3, parse5 7.3.0, Node 24.24.0 and genuine sandboxed Chrome. The existing foreign-content parser check and all 43 loopback browser scenarios passed (36 existing plus two direct/buffered controls and five dashboard modes). Only the API guide is changed in the npm package; no new dependencies, renderer, declaration or version changes. The [foreign-content guide](../../examples/foreign-content/README.md#stream-structured-content) has reproduction commands.

### Native Fastify response (0.3.8, adapter-free example)

**Decision:** Use the existing `htmlResponse` directly with Fastify `reply.send`. The pinned 5.12.10 implementation already unwraps Response status/headers, reads the web stream after socket drain, handles pre-output errors and closes a partial failed response. No renderer adapter or dependency. Application code combines the native request signal with its response-close signal to cancel sibling work after an early 500 or incomplete response.

**Evidence:** Actual installed SSR 0.3.8 and current stable Fastify 5.12.10 on Node 24.24.0, strict TypeScript 5.9.3. Native GET/HEAD/404/400, script-free buffered page, two independent shell-first concurrent requests with distinct matching CSP nonces and second-region-first completion, generic pre-shell 500, late recovery, fatal already-200 body failure, cooperative cancellation and healthy follow-up all passed. The native request signal eventually aborted after an actual GET response disconnect (the response close callback occurred before the signal abort in the baseline probe). A native Response with 201 and a custom header reached the client correctly; onSend still observed reply status 200 and no header before the payload was unwrapped, as documented by Fastify.

A separate 128 × 256 KiB WebStream fixture delivered 32 MiB exact bytes. While the actual HTTP client withheld reads, the initial and three lockfile-reinstall runs each observed 15 pulls, not all 128. This demonstrates bounded transport demand on this local setup, not a universal buffer size or production throughput; Lume's eager data promises are not made lazy by transport backpressure. No compression plugin, browser, HTTP/2, proxy, hosted system or deployment claim. [Reproduction and guide](../../examples/fastify-http/README.md). No runtime/dependency/version changes.

## 0.4.0 · Name reusable TypeScript options

**Decision:** Export `StreamOptions`, `HtmlResponseOptions<P>`, `DocumentOptions<T = DocumentSlot>`, `DocumentSlot` and `SyncDocumentSlot`. The document types are also available from `lume-ssr/render`, next to its rendering function. These names let application or library authors declare reusable helpers without copying option shapes or using `Parameters` on overloaded functions, which selects only the last overload. Do not expose conditional JSX factory/rest-tuple internals. Document the actual accepted child and component return values next to their existing public type aliases.

**Verification:** The actual installed 0.3.8 cannot import these five names (five TypeScript diagnostics); 0.4.0 imports them without diagnostics. Required/optional response props, synchronous document return, async nested slots, invalid options and a downstream helper's emitted declarations are tested using the actual pack. The old direct-call and all six typed export checks remain intact. NodeNext/Bundler, production/development/classic TSX and emitted helper declarations pass with TypeScript 5.4.5 and 5.9.3; React 18/19, Preact and Hono coexistence pass in all 16 combinations on 5.9.3. All 180 core tests passed. The 53 package paths are unchanged; only package version metadata, two declarations, two focused API guides and the changelog differ. SHA-256 fc808031c29a546296ce66557ceff7db2ca91c1fa1709ceeb4e214bf2265211d. No new runtime export, renderer change, dependency or loosened props inference.

**Generated reference:** TypeDoc 0.28.20, Markdown plugin 4.14.1 and TS 5.9.3 against actual installed six declaration files, as in the [Lume Docs adopter study](https://github.com/sathvikc/lume-docs/blob/1c86f3263b86204139ec24e745e100a943cf78c1/docs/design/ADOPTERS.md#generate-api-references-with-typedoc). 52 → 57 Markdown pages, 48 → 56 per-entry-point exports and 15 → 18 re-exports. The same 36 function export entries/61 call signatures and two signatures of the callable `jsxs` alias remain. Both versions generate byte-identical Markdown across repeat runs. The document and stream signatures link their options/slot pages; htmlResponse links its new reusable type and concrete example. The actual TypeScript checker and TypeDoc export names agree.

The [TypeDoc validation rule](https://typedoc.org/documents/Options.Validation.html) flags references to types not included in documentation, not invalid TypeScript. Unsuppressed warnings fall from 17 to 14: StreamOptions, DocumentOptions and both slot names now have public pages; OptionalProps is newly referenced but stays private. Remaining warnings concern JSX/overload inference (Callable, PropsOf, OptionalProps, DirectArgs, ResponseArgs, NonCallable, JSXPropsArgs, JSXChildren, KeylessProps, DevArgs) and small representation aliases (ResolvedChild, Markup, MarkupInput, RenderedElement). These are not separate supported configuration APIs. No warning suppression or claim of a fully expanded generated type system.

Reproduce the two-pack comparison with a separate tools directory containing the pinned TypeDoc, Markdown plugin and TypeScript versions:

```sh
node scripts/check-typedoc.mjs /absolute/typedoc-tools /absolute/lume-ssr-0.3.8.tgz /absolute/lume-ssr-0.4.0.tgz
```

Generate each tarball from its actual checkout with `npm pack --ignore-scripts`. The comparison installs each pack without executing package code, validates exports and signatures and checks repeated Markdown bytes. Development tooling is not part of the shipped package.

### Request-scoped recovery (0.4.0, example and documentation)

**Decision:** Keep the portable renderer unchanged. Request-specific data should be carried in props or closures; Node AsyncLocalStorage context is an application/transport concern, not an undocumented portable isolation feature. A registered progressive recovery is demand-gated; the reader can run it after the handler has returned, under another async context. If existing Node code depends on AsyncLocalStorage, use its supported bind mechanism inside the handler and await lazy work in the bound async callback. Merely returning a lazy thenable from a bound callback does not bind the thenable's later adoption. See [Node's async context API](https://nodejs.org/api/async_context.html) and [Web Streams pull semantics](https://nodejs.org/api/webstreams.html).

**Evidence:** Actual installed SSR 0.4.0 on Node 24.24.0; strict typed fixture and Fastify 5.12.10. The controlled loopback adapter creates independent Responses under two synthetic request scopes, writes each shell, holds further demand, settles data/failure in reverse order, then reads each stream under the other synthetic transport scope. Eight actual HTTP requests (two each) showed: unbound recovery callback and lazy thenable both see the reader's context; bind alone restores the callback but the bare lazy thenable still sees the reader; bind with await restores both; explicit captured values yield only the owning request label regardless of ambient scope. Each eager async component sees its original scope before and after await. Every response has its own matching three-script nonce and no real user data. These negative controls expose a caller-context pitfall, not an automatic cross-request selection by a normal Fastify server.

A direct returned Response consumed outside every ALS scope instead produced a missing recovery scope. The script-free buffered control uses eager unregistered recovery and saw the original scope; canceling after a registered failure settled but before demand invoked no recovery or lazy work and sent no additional chunk. The two concurrent native Fastify Response controls use explicit values and bound-and-awaited recovery; both return only owner labels. Scope behavior may differ on other runtimes/adapters. No production isolation, database authorization, browser or memory-retention certification. Reproduce with `npm run build && npm run verify:context` in the [installed Fastify example](../../examples/fastify-http/README.md#request-context).

### Same-origin-only scripts (0.4.0, source-only prototype)

**Decision:** Do not ship a new external swap API yet. A policy such as `script-src 'self'` blocks the current inline helper and replacements. The [external driver experiment](../../examples/external-csp/README.md) uses a classic same-origin external script immediately after each complete replacement template. It has no global swap function, observer or eval; it validates the marker ID and replaces only a unique target using the same trusted template model. The experiment converts only the exact frozen 0.4.0 fixture chunks, not arbitrary application HTML. A production path would require a real supported versioned protocol and static asset contract; do not depend on this transformation. Retain the existing nonce and buffered paths.

**Verification:** Actual installed 0.4.0, Node 24.24.0, Playwright 1.64.1 and sandboxed official Chrome for Testing 156.0.8078.4 (verified archive SHA-256 c3e50596aef52c58f8fda3c6b3411c33d34c88b177b3ed1c2243359fd3b8ba20). Fifteen real loopback browser controls: nonce and external final DOM equality, out-of-order sibling and nested completion, retired fallback, escaped tag-like data, labelled edited input's same node/value/focus, held driver, no-inline-style policy, blocked inline/external scripts, scripts disabled, driver 404, script-free buffered control, late recovery, missing/duplicate marker, fatal failure and two disconnect paths (including a held script request). The driver hold prevented later DOM updates after the origin sent every chunk. Letting it complete allowed replacements in order; HTML stream cancellation stopped further response chunks but did not establish cancellation of the outstanding static transfer. No universal browser, security or accessibility guarantee.

**Payload:** The [recorded sample](../../examples/external-csp/evidence.json) compares 1,625 emitted HTML bytes for nonce swaps versus 1,257 HTML bytes + 532 unminified driver body bytes for external swaps; 1,789 total body bytes on this page (164 more), excluding HTTP headers/framing/compression. Buffered: 610 bytes. Successful external scenario made one actual driver request for three script elements; the missing-driver scenario made three. Browser route interception blocks all non-loopback requests and disables normal HTTP cache. No general latency or caching claim. The browser's parser-blocking classic script behavior follows the [HTML standard](https://html.spec.whatwg.org/multipage/scripting.html#the-script-element). Neither making scripts async nor deferring them preserves the same incremental ordering automatically.

No runtime, types, version or dependencies changed. The prototype and its browser tooling are source-only.

### Compare mixed static HTML and keep the runtime (0.4.0, benchmark-only)

**Decision:** No renderer or version change. The [mixed comparison](../../bench/mixed/README.md) adds four varied typed common-subset workloads to the older fixed 100-row table. Actual installed Lume 0.4.0, React/ReactDOM 19.3.1, Preact 11.3.0/render-to-string 6.8.4, Hono 5.0.5 and Kita 5.0.3 produce 160 parse5-verified expected trees across all variants; raw bytes differ because entity spellings are equivalent. Kita explicitly marks text leaves safe and encodes literal attribute ampersands. As a documented post-primary sensitivity, a minimal-copy equivalent adapter reduced Kita's overhead; we repeated the entire five-engine protocol instead of retaining a flattering primary ranking. Both exact-output comparisons and all raw samples are archived.

**Measured:** Seven fresh sequential randomized rounds for each set (70 renderer processes total), Node 24.24.0, Linux x64 AMD EPYC 9V74, one CPU affinity, same fixed counts and seed in both sets. Corrected median µs/page docs/inventory/sparse/dense: Lume 25.40/56.99/51.50/249.61; React 33.74/85.69/119.25/237.67; Preact 23.39/62.96/113.40/155.52; Hono 34.25/101.44/119.93/254.56; Kita 19.44/52.19/106.61/196.35. Lume is fastest on sparse text here, but not docs, inventory or dense. These are construction/serialization plus UTF-8 length checks, not production latency or equal hydration/streaming semantics. Full wall/CPU distributions, import/first mixed render, post-GC heap and peak process RSS in the [summary](../../bench/mixed/evidence/summary.json).

**Tuning:** Corrected docs exceeded the 20% investigation gate in six of seven paired rounds. Actual 80,000-page profiles showed h() 2,788 of 14,313 self-samples, escapeDense 2,106, escapeHtml 1,339. One frozen candidate skipped the known clean prefix in short escaping. Both confirmations produced exact bytes for all 32 variants; docs 25.99 → 23.83 and 25.05 → 23.30 µs, below the predeclared 15% improvement gate. Inventory 58.26 → 63.76 and 59.14 → 57.44; dense slightly slower. Same/duplicate module baseline controls retained, no runtime patch. The existing safe escaping and documented contracts remain intact.

### Native form submission (0.4.0, example and documentation)

**Decision:** Keep native HTML semantics. No form-specific runtime or React-style value/selection rewriting. Existing inventory and streaming form examples cover basic search, receipt and editable fields outside swaps; the [typed native forms recipe](../../examples/native-forms/README.md) instead measures the browser's actual entry list and GET/POST submission, including repeated controls, submitter overrides, the disabled fieldset legend exception, external form ownership and accessible error associations. Request parsing and validation remain application responsibilities.

**Verification:** Actual installed 0.4.0, Node 24.24.0, TypeScript 5.9.3, Playwright 1.64.1 and sandboxed official Chrome 156.0.8078.4. Page JavaScript disabled, script-src none, loopback only. Two native GET, two invalid POST (422), two corrected POST (200) navigations across renderToString and resolved htmlResponse; native required validation and type=button prevented navigation, FormData with/without submitter matched expected ordered entries. Checked/radio and selected multiple values survived re-render; disabled/unselected controls omitted, readonly and external form controls included. LF initial/edit value and CRLF wire normalization matched HTML. Literal entity and tag-looking synthetic data stayed text. Four HTTP document comparisons were byte-exact after only form action substitution, no scripts or markers; duplicate/unknown choices 400, wrong content type 415, oversized body 413, PUT 405, HEAD empty and missing path 404. Repeated [evidence](../../examples/native-forms/evidence.json) identical. No runtime, version, package or dependency changes; examples and browser tools source-only. No real writes, production security or cross-browser/AT guarantee.

### Repeated inline SVG references (0.4.0, example and documentation)

**Decision:** Keep native document IDs and literal JSX attributes. Each component occurrence receives a unique stable simple prefix from the caller; no global counter, implicit attribute rewriting or React-style useId. The original single-chart example cannot expose document-wide ID collisions. The [repeated chart fixture](../../examples/foreign-content/README.md#reuse-svg-components-without-id-collisions) demonstrates a practical composition pitfall, not a renderer bug. IDs in inline SVG are not scoped to each SVG root. React's [useId](https://react.dev/reference/react/useId) solves a framework-specific server/hydration concern; ordinary static HTML here needs only caller-owned IDs.

**Verification:** Actual packed 0.4.0, TS5.9.3 NodeNext automatic JSX, Chrome for Testing 156.0.8078.4 sandboxed, Playwright1.64.1 and PNGJS7.0.0. Six duplicate IDs cause west's title/description, gradient/clip/filter and use references to resolve to east; observed use width30 vs expected80, both charts' four interior RGB samples identical, west accessible name missing. Unique occurrence prefixes make all six references local and all 14 document IDs unique, preserve SVG case/namespace/viewBox/preserveAspectRatio and HTML foreignObject child; escaped title strings and two role/name associations match. Real HTTP static and async resolved-stream bodies byte-identical, no JS. In the nonce-enabled progressive case the held east chart remains pending when west completes; west's DOM and pixels are already correct, final main DOM, document ID count/duplicate check and sampled pixels match the static result. Two independent browser runs reproduced exact [evidence](../../examples/foreign-content/scoped-evidence.json). The actual screenshot pair exposes the wrong red/green/short west bars versus corrected blue/purple/wide bars; source-only. No cross-browser/AT/production guarantee, no runtime or package/version changes.

### Hono middleware, status and local transport (0.4.0, example and documentation)

**Decision:** Keep the portable renderer unchanged. The older Hono example tests in-process Fetch dispatch only. The [typed local integration](../../examples/fetch-hono/README.md#use-hono-middleware-and-a-real-node-server) uses Hono 5.0.5 and @hono/node-server 2.2.0 (overrideGlobalObjects:false). A separately returned native Response in the tested Hono version dropped the header and cookie prepared before next(), and c.status(202) left its status 200. Preserve prepared metadata by using Hono's c.body(response.body,{status,headers:response.headers}), not materializing the stream; for buffered pages use c.html(await renderToString(...),status,headers). Distinct Hono and Lume JSX compiler sources remain in separate typed files. Early raw HEAD handling inside middleware avoids Hono's GET dispatch and starts no rendering. Application prerequisites, status, cookies and request cancellation stay outside renderer.

**Evidence:** Actual installed SSR0.4.0, Node24.24.0, TS5.9.3; three repeated direct Fetch plus actual loopback Node HTTP rounds. Correct route status202, both distinct before/after headers and cookies, buffered/resolved body exact, escaped text, HEAD no render,204/404, early shell, second-before-first completion and distinct nonce. Buffered failure Hono onError500; direct progressive pre-shell error returns202 then read rejects; node-server2.2.0 returns500 Internal Server Error before shell and does not call Hono onError. Late recovery and fatal body error tested; client abort after shell cooperatively aborts both loads, healthy follow-up. Direct Fetch fatal test explicitly completes leftover application work. Actual built-in Hono gzip emitted 10 wire bytes/0 decoded HTML 200 ms after framing while gates held in all three trials, final523–524 compressed/1088 decoded, exact markup except nonce vs uncompressed route despite gzip acceptance. No universal compression/backpressure/memory or production guarantee. [Receipts](../../examples/fetch-hono/http-evidence.json). Real sandboxed Chrome156.0.8078.4 and Playwright1.64.1 confirms actual nonce-protected swaps, correct separate cookies, escaped text and no-JS resolved and separate Hono JSX route; [browser receipt](../../examples/fetch-hono/browser-evidence.json). Example dependencies only; no runtime/version/package changes.

### Ordered async fragments (0.5.0)

**Decision:** Add the separate renderSequence(open,{signal}) API, preserving renderToStream and all existing renderer paths. Actual installed 0.4.0 renders an unsupported generator root as [object AsyncGenerator]; its ordered report requires application-owned Web Stream plumbing. Native ReadableStream.from is absent in verified Node18.20.8, and its actual Node24 next failure does not invoke iterator.return (0 calls versus 1 with the new helper). The new source factory explicitly returns an AsyncIterator<Child>, invoked only on demand; each fragment resolves using normal child escaping, with raw() for trusted document delimiters. No automatic generator detection, parser, implicit script or new dependency. Retain the older custom-cursor recipe: wrapping a noncooperative custom cursor in an async generator may defer return behind pending next, and the old recipe closes immediately on its tail. The new helper is for the normal cooperative-generator case and cannot guarantee cleanup of arbitrary noncooperative work.

**Evidence:** [Frozen ordered-sequence comparison](../../bench/sequence/README.md). Actual 0.4.0 and candidate installed package, 84 fresh processes across seven-pair immediate and paused confirmations plus duplicate A/A; every 50k output exact 5,037,842 bytes, 50,002 chunks and original SHA256 d7bf048d4a5c347d7d8e8358a0b58b5f5a033efee8111e0b98972c21a851124e. Paired median wall slowdown +9.39/+11.14% immediate and +7.64/+4.12% paused; A/A +3.88/−2.10%. Below predeclared 15% gate, no speed improvement claim. Actual finite 0/1/4/50k parity, parse5 control, strict Node18.20.8 and Node24.24.0 189 tests, installed TSX positive/negative. Browser sandboxed Chrome156.0.8078.4 with JS disabled, actual HTTP script-free header while row gate held, then exact four rows and completion footer; HEAD, early503, buffered500, already200 failed body without footer and cooperative disconnect verified. Explicit cancellation waits return and preserves its error; outer abort errors reader promptly and cleans up in background, no guarantee of timely noncooperative cleanup. No universal memory/latency/browser certification. The helper is the only new runtime module; no existing renderer path changed. Final package SHA256 797daa2e6ba7cbee917c5217b62e8acec3ceb48364dba16fa48fc2eba6428814; 53 → 54 paths, eight prior workload byte receipts exact, actual packed ESM, six subpath/type modes, NodeNext/Bundler classic/prod/dev TSX and final browser/HTTP receipt repeated unchanged.

### Iterator protocol edge cases (0.5.1)

**Decision:** Fix independent-review findings in the new ordered sequence helper, not the public API. Observe accessible own data child promises if a done getter or next/return assimilation fails, never invoke an unused value getter, catch descriptor traps during best-effort cleanup and preserve an abort that occurs during descriptor lookup. Invoke the callable next method with Reflect.apply instead of its shadowable call property. Observe an invalid native async factory even if reading next fails. Keep primary reader/cleanup errors and exactly-once return; inaccessible or uncooperative application work remains its owner's responsibility.

**Evidence:** [Strict subprocess and paired patch evidence](../../bench/sequence/edge-cases.md). Eight defects (three independently reported and five adjacent) reproduced on actual installed 0.5.0 on Node18.20.8 and24.24.0; unused accessor control passes. All nine cases pass on installed0.5.1, full190/190 tests both runtimes, packed six typed paths/TSX and original HTTP/browser/iterator report receipt exact. Actual 84 fresh-worker comparison sequence→sequence with identical 50k bytes/chunks and cursor counts; paired median wall change +1.96/+0.60% immediate and −0.85/+3.11% paused, A/A +0.04/−0.74%; individual outliers remain, no general speed claim. Final pack54 paths, same API/dependencies, only sequence.js/version/two Markdown package entries change, SHA256 964de5dfaed451046aeeeebbcba6dd69415feb3b807e1d4b193825e86c93a069. Main, release tags and deployment untouched.

### Native declarative shadow DOM (0.5.1, example and documentation)

**Decision:** Existing JSX emits native declarative shadow templates, slots and custom element tags without a new component API or runtime. The [typed supply cards](../../examples/shadow-dom/README.md) show encapsulated styles and duplicate internal IDs that resolve independently, a no-JavaScript native form, optional external upgrade that preserves the existing root, and a progressive whole-card replacement. Unlike document-inline SVG IDs, each shadow root has its own scope. Direct Suspense inside an authored template remains rejected; the current swap lookup is document-level. Reattaching a same-mode declarative root clears it in the browser; no automatic hydration or polyfill. The application controls styles, interpreted attributes, server validation and CSP.

**Evidence:** Actual packed 0.5.1, TS5.9.3 NodeNext JSX, sandboxed official Chrome for Testing 156.0.8078.4 and Playwright1.64.1 on Node24.24.0. Static and resolved HTML byte-exact (1,683 bytes); both roots have correct local labels, named/default slots and computed styles. No script executes on the native route, attacker-shaped text is literal and no img is parsed. Keyboard opens details; actual GET receipt contains east/3, independently edited west remains 4. Closed root has null shadowRoot but Chrome's accessibility tree contains its heading. Held external module preserves root/input identity and value7 then updates to9; same-mode attachShadow clears its children. Held west progressive replacement creates the whole shadow root after east's input is edited to5; disabled or CSP-blocked scripts leave west fallback. Direct template-contained Suspense rejects; [browser receipt](../../examples/shadow-dom/evidence.json) and genuine screenshot preserved. No runtime, version or package dependency change.

### Ordered reports on native Bun and Deno (0.5.1, example and documentation)

**Decision:** No server adapter or core change. The existing 0.3.1 native Fetch/Streams checks covered progressive rendering; the [native ordered-report fixture](../../examples/native-sequence/README.md) now tests renderSequence over actual native HTTP on the current package. Fatal prerequisites should be checked before returning a streaming Response; native host failure outcomes differ even before the first yield. Request.signal is forwarded to the sequence and the producer's own work signal is used for cooperative reads. The transport can pull ahead of the network client; no per-packet, bounded-host-memory or production latency promise.

**Evidence:** Installed 0.5.1, official verified Bun1.5.0 and Deno2.9.10 (legacy and no-legacy abort), separate Node24.24.0 raw HTTP client, sandboxed Chrome156.0.8078.4/Playwright1.64.1. Two repeat-identical receipts: complete 227-byte body and hash identical across all three, shell before rows, later row released first but output ordered, paused client resumes, exact escaped text and script-free browser DOM under CSP. HEAD no producer,404 and preflight503. Early iterator failure Bun connection reset/no status versus Deno202 empty incomplete body; late failure all202 incomplete, no footer, exactly-once return and work abort. Both host modes likewise cancelled a pending cooperative producer without forwarding the request signal in this bounded control. Normal exhaustion six next calls, one finally, no return/work abort; only Deno legacy request abort on success. Deno info.completed resolves even on disconnect and incomplete failure. Existing progressive/direct/native typed 0.5.1 portability suite passed again. [Wire and browser evidence](../../examples/native-sequence/evidence.json), source-only; no runtime/version/package/dependency change.

### Concurrent slow-client ordered reports (0.5.1, benchmark and documentation)

**Decision:** Keep the current renderer. Unlike the serial 50,000-row direct sink, the [concurrent loopback benchmark](../../bench/concurrent/README.md) compares actual installed manual and sequence reports over the same Node HTTP pipeline, eight concurrent clients and a controlled source, including deliberate slow and canceled clients. No consistent regression met the predeclared >20% timing or >20% and >8 MiB memory gate. Do not claim per-chunk network demand: a slow or disconnected client may have read-ahead work in transport buffers. Keep application source reads cooperative and bound report and request sizes.

**Evidence:** Node24.24.0, 30 fresh sequential server trials, 10 A/B and five same-code control pairs. Every trial verified six 12,880,479-byte complete reports (per-request ID and escaped payload independent SHA256) plus two exact 4,640-byte canceled prefixes. All 240 producer lifetimes released once, peak eight concurrent sources, zero live/active at end. All canceled sources produced 63 rows before close; slow sources produced 447–959 rows at scheduled120ms observation while clients paused. Fast paired medians −2.48% and +16.61% vs A/A +9.81%; all-client wall about720ms, sampled RSS about60MiB and sampled heap about13MiB, post-GC heap delta0.57–0.60MiB including counters/caches. [All raw trials](../../bench/concurrent/evidence/results.json.gz) and [summary](../../bench/concurrent/evidence/summary.json). These are shared-host local synthetic HTTP measurements, not production throughput, kernel buffer size, per-request memory or leak certification. Runtime/version/package unchanged.

### Public representation caching (0.5.1, example and documentation)

**Decision:** Keep HTTP caching, routing and authorization in application code. The [public catalog example](../../examples/public-cache/README.md) prebuilds finite immutable per-revision/locale/encoding representations, computes strong SHA256 ETags over actual wire bytes, and atomically selects a published snapshot. The current alias is public,no-cache; explicit version URLs are immutable and retained; both vary by Accept-Language and Accept-Encoding. A separate synthetic personalized route is private,no-store and has no ETag; no shared nonce or state cache. Read-only ETag preconditions use strong If-Match then weak If-None-Match, including wildcard/list syntax; 304/HEAD use empty standard Response, not htmlResponse. This is bounded application example, not general cache/negotiation middleware or production storage.

**Evidence:** Actual packed0.5.1, TS5.9.3 NodeNext typed JSX, separate raw Node24.24.0 HTTP client and sandboxed Chrome156/Playwright1.64.1. Repeat-identical [receipts](../../examples/public-cache/evidence.json): all eight encoded representations have distinct strong tags matching exact wire SHA; gzip decodes to the corresponding locale bytes. 59 named status/conditional cases including 30 empty304 and 21 200; GET/HEAD metadata, quoted comma/empty member/repeated field/wildcard/weak list matching, strong If-Match precedence, variant and stale mismatch, 406/400/404/405, old immutable revision retained, concurrent selected variants isolated. Only four public renders (two locales × two publications), two uncached private renders; public ignores cookie, distinct private labels, no validators or shared bytes. In-process selection during publication retains old complete snapshot; native no-JS browser shows localized updated content and literal escaped data. No intermediary/browser cache reuse, generic language negotiation, durable storage or security certification claimed. Runtime/version/npm package unchanged.

### Native bounded multipart preview (0.5.1, example and documentation)

**Decision:** Keep multipart parsing, limits and validation application-owned. The earlier native form example was URL-encoded only; the [tiny text-file preview](../../examples/multipart-preview/README.md) uses actual browser multipart POST with optional external fetch enhancement. It counts raw entity bytes before native Request.formData, accepts a single validated boundary and rejects unsupported request encodings, requires one file/validated fields, caps file size and decodes UTF-8. No files are stored, no filename is used as a path, no uploaded text is trusted HTML; every response no-store. Native 422 restores validated text/choices but cannot prefill file input; enhancement sends identical form fields and replaces only the receipt, keeping selection. This is a bounded loopback fixture, not a production upload backend, MIME validator, security scan or aggregate memory bound.

**Evidence:** Installed0.5.1, strict TS5.9.3 NodeNext JSX, actual Node24.24.0 independent HTTP and sandboxed Chrome156.0.8078.4/Playwright1.64.1. Two repeat-identical [receipts](../../examples/multipart-preview/evidence.json): actual no-JS native and enhanced responses match 1,497-byte success (53 synthetic file bytes) and 1,162-byte422, both draft-preserving, enhanced selection retained. Literal escaped filename/note/file text and repeated labels/submitter; no executable nodes. 27 named wire cases, both 413 declared/chunked (after initial1024 held) before parser, exactly8192 reaches parser, malformed body/boundary/repeated/invalid field and file constraints, 408 partial timeout, 405/404/HEAD. Partial socket disconnect starts no parser, zero active/readers/held raw bytes after cleanup, healthy follow-up. Total20 parse starts/18 native successes, two malformed parser errors, max8192 held raw bytes in these sequential tests. No user files or remote endpoints. Runtime/version/package unchanged.

### Native multiplexed HTTP/2 (0.5.1, example and documentation)

**Decision:** Keep transport errors, flow control and cancellation in the Node adapter. The [actual h2c fixture](../../examples/http2/README.md) uses one native session and separate per-stream AbortControllers, reads the first HTML chunk before committing status, waits for drain, and uses stream.destroy(error) for a fatal committed body failure. In the tested Node build, stream.close(INTERNAL_ERROR) reported server reset2 but its client observed reset0 and clean incomplete end; destroy(error) produced client reset2 and ERR_HTTP2_STREAM_ERROR instead. This is observed client/server API behavior, not raw-frame analysis, and only the failing stream is destroyed. No new SSR API or server coupling.

**Evidence:** Installed0.5.1 Node24.24.0, [three exact repeated receipts](../../examples/http2/evidence.json), one actual cleartext loopback session and 13 unique client streams. With16KiB initial receive window and reader paused, the 128-row source stopped at16 generated rows while sibling buffered, ordered and two nonce-progressive streams completed, then resumed to exact1,055,300B and 16 drain waits. Early failure500, late destroy(ERROR) client200/reset2/no clean end/truncated164B; close(2) control client200/reset0/clean end/truncated176B, both server reset2 and no footer. Client cancel code8 after header, one iterator return/finally/work abort, no rows produced. HEAD no producer,404/405, exact independent escaped HTML/status/headers, two distinct progressive nonces and right-before-left patches whose normalized bytes match direct renderer. Same session healthy final request, no session errors/GOAWAY, all handlers finished. No universal flow-control buffer, TLS/ALPN/browser HTTP2, production or packet-capture claim. Runtime/version/package unchanged.

### UTF-8 across ordered fragment boundaries (0.5.2)

**Decision:** Correct renderSequence's byte-stream encoding without new API, dependencies, parser or default renderer changes. Encoding each rendered fragment separately replaced an astral character split across adjacent UTF-16 strings with two U+FFFD. The [Encoding Standard](https://encoding.spec.whatwg.org/#interface-textencoderstream) preserves split surrogate pairs between chunks; retain only one possible trailing leading surrogate across resolved fragments including empty ones. Encode an unmatched remainder at successful exhaustion; discard on stop/error. No new pull or iterator prefetch. Ordinary chunk bytes/boundaries unchanged; an ambiguous high-surrogate-only fragment may emit empty bytes and unmatched EOF a final replacement chunk. Author-level code-point-safe splitting is still useful; this isn't grapheme/HTML parser validation.

**Evidence:** [Frozen Unicode boundary corpus](../../bench/sequence-unicode/README.md) actual installed0.5.1 vs final0.5.2, Node18.20.8 and24.24.0 each136→0 mismatches across2,196 cases, all363 ordinary controls exact chunk boundaries, 12 native TextEncoderStream controls agree. Real local HTTP, parse5 and sandboxed Chrome156: escaped literal text in HTML/textarea/SVG/MathML changed old replacement pair to 🍵; candidate527B exact buffered vs old535B. 192 strict tests both runtimes; exact original ordered-report HTTP/browser and native HTTP/2 receipts; all six packed typed exports/TSX modes. Frozen84 fresh workers 50k exact5,037,842B/50,002 chunks, paired median immediate−1.05/+3.57%, paused+1.73/+2.08%, A/A+3.04/+2.03%; no consistent >15% regression, no general speed claim. Final runtime source byte-identical to measured candidate. Actual pack54 unchanged paths, sequence.js/version metadata/two Markdown only, SHA256 bdc30c7b10bef4fe5319c5ddc5d64918a6d6dcaaff7f6be0a26ba31e122a90c4.

### Standalone app comparison: Kita, Preact and Lume (0.5.2, evidence only)

**Decision:** Position Lume as a portable server-first JSX renderer, not as the only way to build script-free apps. Its ordered Web Stream API packages cooperative cursor cleanup and encoding; direct Node async-generator rendering is an equally simple option for Kita, Preact and Lume. Keep optional progressive enhancement distinct from ordered streams. Do not add client hydration, a router, a framework adapter or new runtime dependency to chase competitors. Compare real developer use before proposing features.

**Evidence:** [Installed app comparison](../../bench/app-adoption/README.md), exact Kita5.0.3/Preact11.3.0+SSR6.8.4/Lume0.5.2, real Node24 loopback and sandboxed Chrome156 with JS on/off. Four approaches preserve native form input/text and complete row semantics, actual321-byte shell while data held, committed late error missing footer, and held source cancellation releases exactly once. Completed bytes equal each engine's buffered output. 4MiB paused-reader gate intermittently exhausted in three of eight recorded runs; separate post-primary16MiB sensitivity stopped at120–122/512 rows, allowed sibling search and resumed to exact output, all256 drain waits. Source-only evidence, no streaming performance or memory rank, no claim of unique script-free behavior; no core/version/package changes. All192 core tests passed.

### Direct ordered response composition (0.6.0)

**Decision:** Add the optional lazy before, render and after callbacks to renderSequence and a thin sequenceResponse helper sharing htmlResponse's metadata validation. A custom data cursor can be passed directly, preserving immediate return of acquired unfinished cursors instead of wrapping them in another generator. Require a typed mapper for non-child source values, and preserve child escaping for every callback. Keep HEAD/null-body status policy, preflight, transport-level first-read handling and business logic in application code. No implicit iterator conversion, new swap scripts, parser or dependency. Normal EOF releases iterator ownership before the completion callback. Cancellation/error discards completion and uncommitted Unicode carry.

**Evidence:** [Installed four-way composition comparison](../../bench/sequence-composition/README.md) against 0.5.2, native Web Streams and JAR4.0.1: 29→8 application adapter lines for equivalent direct cursor ownership and HTML metadata, all 12 complete outputs byte-identical (238/306/364 bytes); unread and shell-only Lume source zero next calls; native encoder path one after shell and JAR four while unread, as expected from its documented render-ahead policy. Held-next generator cancellation waited behind next; direct composition returned the cursor before next settled. Actual HTTP 202 committed failures truncate with no completion, preflight 503/shell 500/HEAD no cursor, client disconnect one return/release/abort. Sandbox Chrome156 no-JS shows shell before held rows and escaped literal data afterward. 201 strict core tests Node18.20.8 and24.24.0, existing six package subpaths and typed contract retained, exact prior 50,000-row ordered-report and native HTTP/2 receipts, root and subpath documentation builds (15 pages/9 assets each). No universal latency, memory, server-adapter or security claim.

### JSX normalized children typing and trust-boundary recipe (0.6.1)

**Decision:** Reuse the factory's existing array-compatible props check for JSX managed attributes. A component with only scalar children could compile (including an optional scalar with no JSX children) even though the runtime always passes a normalized array; a narrow ordinary array rejected a valid single member. Accept one non-array member when an ordinary array is assignable to the declared shape, preserving required fixed/variadic tuple restrictions, union props and direct-render semantics. No runtime changes, no global JSX declarations and no new security API: the existing Fragment recipe encodes ordinary text at trusted-markup roots, including nested asynchronous data, and sequences already encode child fragments. Leave intentional trusted plain roots as before. Interpreted URLs, CSS, scripts, handlers and srcdoc still require application-specific validation; plugins/raw are trusted.

**Evidence:** [Installed before/after diagnostics and trust audit](../../bench/jsx-children-contract/README.md): two original compiled scalar-component runtime crashes now rejected by JSX types, one valid string-array child now accepted, direct scalar render unchanged. Actual Preact11.3+SSR6.8.4 preserves scalar children; Kita5.0.3 explicitly distinguishes raw children and safe text. Nine installed escaped root/array/stream/response/sequence outputs byte-identical at134B; trusted markup still passes; actual sandboxed Chrome156 no-JS/parse5 shows literal text with no injected nodes; plugin, abort, rejection and registered recovery checks pass. All src files byte-identical to0.6.0; 201 strict core tests Node18/24 and exact prior ordered composition/cancellation, 50k report/browser and HTTP/2 receipts. Packed TS5.4.5/5.9.3 NodeNext/Bundler automatic, development and classic modes (valid new output on both Node versions); all six typed exports, no new runtime or package path. Both site mounts checked 17 HTML pages,743 links/assets,330 fragments and29 GET/HEAD byte checks plus404. No general sanitization, formal security, performance or runtime compatibility claim. Independent review found that inferring an array element from Component’s intersected children type could widen it to Child and reject valid single text children. Indexed element access preserves the narrower intersection; annotated required/optional mutable/readonly array, tuple, nested and mismatched-member fixtures extend the packed checks.

### Automatic JSX required key contract (0.6.2)

**Decision:** Apply the existing keyless component props filter only in the automatic JSX namespace (including JSX dev runtime). A required key previously compiled in automatic JSX but explicit keys can be separated by the compiler and lost, including the createElement fallback. Spread-only forwarding is not a reliable contract. Keep classic h, direct render and manual factory runtime unchanged; use named identifiers for component data.

**Evidence:** [Installed compiler/runtime comparison](../../bench/jsx-key-contract/README.md), TS5.4.5/5.9.3 in NodeNext and Bundler. Auto/dev explicit and post-spread required keys compile but fail in0.6.1; classic/direct receive them. Candidate packed positive/negative fixture preserves named and optional props, union branches, native tags and classic keys. Actual React19, Preact11 and Hono5 probes also omit special key. Runtime src identical,201 strict tests both Node versions, prior trust/ordered composition/50k report/HTTP2 receipts identical. No new runtime dependency/API or broader JSX equivalence claim.

**Review correction:** The original Omit key check discarded named fields on indexed component props. Inspect only the explicit key property using a mapped type, and replace the analogous child-prop omission with key remapping so direct factories preserve required indexed fields. The installed indexed probe reproduces both valid JSX/fallback rejections and checks the corrected behavior, including missing/wrong id, required-key, generic, intersection and union controls. Version stays unpublished0.6.2; renderer unchanged.

### Direct ordered HTML through native gzip (0.6.2, example-only)

**Decision:** Keep compression and transport in the application. Prior Express/Caddy/Hono compression fixtures cover progressive Suspense; the [direct ordered compression example](../../examples/ordered-compression/README.md) verifies script-free sequenceResponse with native Node identity/default gzip/sync-flushed gzip. No runtime dependency, codec option or version change. Codec framing is not decoded HTML; synchronization improves early decode at the expense of ratio. Independent transport buffering still applies.

**Evidence:** Three actual installed0.6.2 Node24.24.0 local HTTP/1.1 trials and sandbox Chrome156 without JavaScript. Held32-row source produced zero rows while identity164B and flushed gzip133 coded/164 decoded delivered shell; native default gzip10 coded/0 decoded after held200ms. All complete2064 decoded bytes exact; coded354 default/641 flushed, no universal ratio claim. Paused 256-row/22,385,548B synthetic poorly compressible body reached stable47 identity/75–94 default gzip/75–94 flushed rows; resumed exact, drains256/2/2, coded16,867,758 default/16,873,357 flush. Browser heading and empty table visible before release on identity/flushed,32 correct rows after, strict CSP no injected nodes. Client disconnect released direct cursor once in all3 modes; late already-200 fatal failures no footer, preflight503 and empty HEAD no producer, explicit unsupported coding406. Controlled local observations, not production timing, universal demand, memory, browser paint or proxy guarantee. Package/version/runtime unchanged. Both Node18/24 pass201 strict core tests; six packed typed exports, all JSX modes and historical trust/ordered composition/50k report/HTTP2 receipts exact.

**Review correction:** GET and HEAD initially diverged for deterministic preflight and capacity failures (503 versus200; gzip HEAD incorrectly advertised compression for identity failures). Reorder method/encoding/preflight/cap decisions before successful HEAD and use a bodyless finish helper; no HEAD cursor. Three fresh full receipts show matching status/type/encoding/CSP/cache/Vary and zero payload even on an independent raw HTTP/1.1 socket, zero HEAD task/acquisitions, success200, preflight/full/full-preflight503 at actual128 capacity, unsupported406 and invalid method405. Compression small/body/browser/cleanup results exact; paused identity47 and gzip85–94 rows in the corrected sample. Fresh201 strict tests on Node18/24, packed consumer and byte-identical 0.6.2 archive. No runtime change.

### Native boolean form attribute typing (0.7.0)

**Decision:** Keep the existing serializer; earlier parser, leading-newline, native form and trust checks already cover the normal text/value paths. Valid native HTML pasted into typed JSX was rejected for both the empty and canonical attribute-name string spellings of the five explicitly typed boolean form attributes (checked, disabled, required, readonly, selected). Accept both lowercase string forms as well as booleans. The [HTML boolean attribute rules](https://html.spec.whatwg.org/multipage/common-microsyntaxes.html#boolean-attributes) define presence as true; deliberately reject string "true"/"false", unrelated names and numbers on those fields. Existing boolean rendering, interpreted attribute trust, permissive unlisted attributes and native defaults are unchanged. Readers of these five HTMLAttributes properties must now account for strings; an empty string is present despite its JavaScript falsiness. No runtime API or dependency.

**Evidence:** [Installed before/after form investigation](../../bench/native-boolean-attributes/README.md): 120 baseline TS2322 diagnostics (ten valid literals per twelve configurations with TS5.4.5/5.9.3, NodeNext/Bundler, classic/automatic/development JSX) become zero; five negative controls remain rejected, all corrected builds execute on Node18.20.8/24.24.0. Baseline emitted JS and typed candidate produce exact 674-byte literal and 636-byte shorthand forms; resolved and ordered Fetch parity, parse5 equivalent semantic tree, actual sandboxed Chrome156 JavaScript disabled, CSP script-src none. Both native forms prevent invalid navigation then submit the same seven GET entries, including escaped text, selected/checked values, readonly and CRLF-normalized textarea, excluding disabled/unchecked fields. No DOM marker or script. The browser receipt is byte-identical. All201 strict tests on both Node versions; full packed consumers both compilers; original trust, ordered composition, 50,000-row ordered report and HTTP/2 receipts exact. All55 package paths unchanged; only types/index.d.ts, package.json, docs/api-elements.md and CHANGELOG.md contents differ. Runtime byte-identical. The reviewed 0.6.3 candidate archive had SHA256 2cf5bde5eb82d50a8c1cde7064243ffce5562da70c094d89931e6460d6b52129; the unpublished release was relabeled 0.7.0 because the wider exported attribute fields affect read-side assignments. No renderer or declaration changes accompanied the relabeling. Final 0.7.0 archive SHA256 163be612666e202a35b6dc229440340c34742ece40a5516f56a59ac2c1168737. No browser breadth, security certification, new feature or performance claim.

### Direct ordered responses on native Bun and Deno (0.7.0, example only)

**Decision:** Keep the existing direct sequenceResponse API and native Fetch Response integration. The original 0.5.1 native generator example already covered script-free reports; the [new direct-cursor comparison](../../examples/native-sequence/README.md#direct-cursor-composition-070) tests optional before/render/after callbacks, direct cursor ownership and cooperative abort against an explicit zero-high-water-mark native Web Stream with the same cursor and HTML renderer. Applications own preflight/status/method decisions, cursor release and transport errors. No runtime, version or dependency change.

**Evidence:** Three fresh installed0.7.0 runs on Node24.24.0, Bun1.5.0 and Deno2.9.10 both abort modes, independent HTTP/1.1 client and sandbox Chrome156 without JavaScript. 24 host/mode cases, 194B exact small output with shell before held rows, correct order and literal escaped text, 24 browser navigations, direct-reader shell-only zero cursor. Paused 256-row identity body sample62–96 rows, every resumed exact 16,779,631B, no fixed transport buffering guarantee. 48 actual disconnect controls with and without request.signal forwarding, pending work stopped before gate release, one return/release/abort; normal EOF one release without return or work abort, committed202 late failure incomplete and no footer. Deno legacy request abort after success did not abort exhausted work. Same lifecycle outcomes for explicit native control, no performance/uniqueness/production guarantee. Package SHA256 unchanged at163be612666e202a35b6dc229440340c34742ece40a5516f56a59ac2c1168737. Strict201 core tests each Node18/24; historical trust, ordered composition, 50,000-row report and HTTP/2 receipts exact in the first actual run before cloud reset; all current direct receipts were reproduced freshly and preserved.

### Dynamic accessibility attribute diagnostics (0.7.1)

**Decision:** Improve the opt-in accessibility warning plugin, not the HTML serializer. Missing alt/title/href diagnostics previously tested object membership even when null, undefined, false, inherited or non-enumerable props emitted no attribute, and case-sensitive matching missed valid HTML casing. Check own enumerable data descriptors for presence; avoid early evaluation of getters, whose emitted value remains unknown until serialization. Keep empty alt and href semantics, the existing warning about intentional anchor placeholders, and other checks unchanged. The plugin remains advisory and must run after any transforms it should observe. No default-path, JSX type, dependency, output or new API changes.

**Evidence:** [Installed before/after accessibility fixture](../../bench/a11y-attributes/README.md): 14 false negatives and three false positives become zero across20 concrete cases, exact1,673B HTML and same parse5/Chrome156 DOM, keyboard order and CDP accessibility tree (two named links/images, pressed false, checked mixed). Native no-JS details and popover open via Enter, Escape closes popover, SVG aria-hidden unchanged. Actual TSX, loopback and script-src none. Three focused core regressions cover omitted/inherited/non-enumerable data, case and empty-string controls, getter read once, prior plugin transform. All204 strict tests pass on Node18.20.8/24.24.0, full packed TS5.4.5/5.9.3 classic/automatic/dev in NodeNext/Bundler and all six typed entry points; historical trust, direct ordered composition, 50,000-row report and HTTP/2 receipts byte-identical. Same55 package paths, only a11y.js, package.json and two Markdown files change. No broad accessibility or assistive-technology certification. Package0.7.1 SHA256 cbb7bf3f17aa2854e8c5f38d2ccf465dc2bcc74f45836df31dd4cdf22c331194.

### Per-tenant asset composition without mutable plugins (0.7.1, guide only)

**Decision:** Keep the process-global plugin registry for startup-time invariant transforms, not request scopes. The earlier AsyncLocalStorage probe covered demand-gated recovery; the [two-tenant composition example](../../examples/tenant-composition/README.md) now demonstrates a separate practical customization problem: per-tenant asset URL prefixes alongside a global image loading default. Pass an immutable selected configuration into ordinary typed components, data loads and recovery callbacks. The application owns authorization, asset selection, URL policy, caching and transport. No new API, dependency, runtime, type or version change.

**Evidence:** Three repeat-identical current-package receipts, actual Node24.24.0 loopback HTTP and sandbox Chrome156/Playwright1.64.1. Eight requests concurrently held across progressive, resolved, ordered and progressive recovery; beta finishes before alpha is released, all tested HTML retains its own prefix and data. Exact resolved/ordered479/469B per tenant, four distinct matching CSP nonces, eight browser navigations (script-free resolved/ordered, nonce progressive/recovery) with matching actual image requests, locale/theme/alt/defaults and escaped text. Synthetic negative server demonstrates per-request global hook replacement causes alpha late asset to point to beta while its shell/data remain alpha. No actual private tenant data, authentication, security or general cross-request isolation guarantee. Resolved HEAD has no task and matching headers; duplicate capacity503 and unknown404 GET/HEAD. Strict204 tests each Node18/24, both full packed TS5.4.5/5.9.3 and all12 new fixture type-check configurations, historical trust/composition/50k/HTTP2 receipts exact. Final installed guide-only package repeats the exact receipt; same55 archive paths and only docs/extending.md changes, SHA256995d27b4f110980acf5ffb815024a053a258d612c21c232904602ca8cde31c0c.

### CSSOM float alias in style objects (0.7.2)

**Decision:** Map the exact CSSOM `cssFloat` alias to the native `float` property when formatting a style object, following the [CSSOM contract](https://drafts.csswg.org/cssom/#dom-cssstyleproperties-cssfloat). Prefer literal float for new declarations. Leave the public camelToKebab helper, strings, other CSS names, vendor handling, custom property case, declaration order and value encoding unchanged. Style object values remain strings or numbers, with no inferred units or null/undefined omission. No blanket CSSOM normalization, sanitizer, type or dependency change.

**Evidence:** [Installed typed browser/layout comparison](../../bench/cssom-style/README.md) on actual Chrome156/Node24, JavaScript disabled: baseline right alias float:none/x0 vs native right/x180 in240px frame, candidate JSX and factory match native literal and CSSOM assignment. Four computed layout cases corrected; exactly five alias declarations are the only HTML difference (2497→2477B), resolved and ordered Fetch parity. Prior WebKit clamp40px, case-sensitive theme, numeric/no-auto-unit and escaping controls unchanged; both browser receipts repeat exact. All205 strict tests Node18/24, both full packed TS5.4.5/5.9.3 and all JSX paths; historical trust/composition/50k/HTTP2 receipts byte-identical. Existing paired table medians4777.5→4842.5 pages/s and ordinary-style7047B paired median time +1.64% vs A/A −4.64%, shared-host variation and no general performance conclusion. Same55 package paths; only utils.js, version metadata and two Markdown docs differ. Final0.7.2 archive SHA2564d282ffbe3a6c80df3d44ef5b5d6480aae2446ed0333bc80352df7f61addd583. No cross-browser or CSS validation guarantee.

### Native Node response cookie fields (0.7.2, guide only)

**Decision:** Do not add a cache API: the earlier public catalog already proves conditional GET/HEAD, bodyless304, weak/strong comparisons, variants, revisions, private no-store and no repeated public rendering; the entire59-case receipt was reproduced unchanged. Cover an adjacent real adapter hazard instead. [Set-Cookie is not a list field](https://www.rfc-editor.org/rfc/rfc9110.html#section-5.3). Return native Response to a Fetch-capable server where appropriate; in plain Node HTTP, filter the special field out of Object.fromEntries and forward the original array (or server-side getSetCookie when supported). Do not split by commas, infer support from Node major version or add generic auth/cache middleware. No runtime/type/dependency/version change.

**Evidence:** [Actual cookie bridge](../../examples/node-cookie-bridge/README.md), three repeat-identical installed0.7.2 receipts on Node18.12.1,18.20.8 and24.24.0, sandbox Chrome156 noJS. Native Response/htmlResponse/sequenceResponse identical metadata and73B HTML on each host. Older18.12.1 lacks getSetCookie, exposes one combined field; Object.fromEntries forwards that, Chrome stores only theme with wrong path/HttpOnly. Newer hosts expose three fields but flatten retains last one, Chrome stores only detail. Application-owned array sends all three on every host, modern accessor sends all three where present, unsupported route501 before work. Per run27 GET/27 HEAD/27 raw HEAD,24 exact successful GETs, zero HEAD bytes/work,16 browser contexts with actual path-scoped follow-up requests. Tiny fixture buffers bodies to isolate metadata; direct host pipeline control older18.12.1 native and resolved HTML ERR_STREAM_PUSH_AFTER_EOF, ordered passes; both newer builds pass. No auth/security/caching/streaming guarantee. Strict205 tests Node18.20.8/24.24.0, both full packed TypeScript suites and all12 new fixture configurations, historical trust/composition/50k/HTTP2 plus public-cache receipts exact. Final installed docs-only package repeats exact evidence, same55 archive paths, only docs/api-streams.md differs; SHA25611001981d8290356d7d51ae543a3dec28efd7d78e69671b930b86141762072e8.

### Nonce swaps with Trusted Types enforcement (0.7.2, guide only)

**Decision:** Keep the current built-in progressive swap path. Its server-emitted templates are parsed by the browser and their nodes moved using replaceWith, not an HTML string assignment. Test the combination of fresh matching nonce/strict-dynamic script policy with [Trusted Types sink enforcement and no allowed policies](https://www.w3.org/TR/trusted-types/). The fixture explicitly permits style attributes (not inline scripts) for the temporary display:contents marker; policy and trust choices remain application-owned. No policy creation, new runtime API, dependency, type or version change. No claim that Trusted Types sanitizes server-generated HTML, authorizes app sinks or works across all browsers.

**Evidence:** [Actual installed browser fixture](../../examples/trusted-types/README.md), three repeat-identical receipts on Node24.24.0 and sandbox Chrome156.0.8078.4/Playwright1.64.1. Separate ordinary nonce-authorized script detects support and gets TypeError for innerHTML string assignment and policy creation, two enforced sink/policy events and unchanged DOM. Child-first and parent-first nested swaps complete after independent sibling, each1627B/four matching scripts/zero observed violations; late parent recovery retires child,1257B/three scripts/zero events. Literal markup/template-closing strings remain text, no injected element/handler, edited stable input node/value/focus preserved. Wrong nonce four script-src-elem enforced violations and fallback retained. Resolved716B and ordered557B JavaScript-disabled complete with no scripts/markers. Existing full check-stream browser regressions pass; strict205 tests Node18.20.8/24.24.0, both packed TS5.4.5/5.9.3 and12 fixture compiler modes, historical trust/composition/50k/HTTP2 receipts exact. Final installed doc-only archive repeats exact new receipt; same55 package paths, only docs/api-streams.md differs; SHA25662d39bfdf00290f9c9d7750e97b7421950002ddb5787ef0a9674ce49163189d2.

### Generic component specialization (0.7.2, guide only)

**Decision:** Retain the direct helper overloads and normal JSX inference. A generic list with a constrained row and callback reveals both sides of the existing Parameters-bound tradeoff: valid narrower callbacks can be rejected, while a generic field/value relation can become a union and let an invalid pair compile. Use ordinary TypeScript [instantiation expressions](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-7.html#instantiation-expressions) to specialize once before h or the direct rendering helpers, or defer an inferred JSX expression in a callback. A specialized alias is the same function at runtime, without an assertion or wrapper. Keep the unspecialized bound limitation explicit; do not add a broad props-driven overload that could widen unrelated required props or imply general generic correlation. Overloaded functions may still need a typed wrapper. No runtime, declarations, exports, dependency or version change.

**Evidence:** [Installed generic component audit](../../bench/generic-components/README.md) compares native function inference, JSX and direct helpers with actual compiler output. All12 configurations (TS5.4.5/5.9.3, NodeNext/Bundler, classic/automatic/dev) report four false rejections in the unspecialized list, while emitted JS renders exact HTML; four invalid generic field calls compile but actually throw TypeError on both Node18.20.8 and24.24.0. The added passing packed consumer specializes the row and field components, checks exact escaped HTML through inferred/explicit JSX, direct h/createElement/automatic factory, direct render/Response and ordered-source mapping, and verifies 16 negative checks including value correlation, wrong callbacks, missing required props, scalar children, mandatory key, indexed and union props. Normal JSX and native inference remain available. The 12 compiler configurations and both hosts pass; all205 strict core tests on both hosts, both full packed consumer suites, trust/ordered composition/50,000-row ordered report/HTTP2 historical receipts byte-identical. Same55 package paths, only docs/api-rendering.md bytes differ from approved 0.7.2. Archive SHA256 1fe1590ea8748d6f9f5cbda072b1c3c461fe8e927ecbca9c95968840d6b90a08. No claim that specialization validates runtime data or fixes all unspecialized direct generic inference.

### Bounded row preparation inside an ordered cursor (0.7.2, guide only)

**Decision:** Keep concurrency application-owned. Earlier proofs concern separate requests, ordered next() demand, compression and database cursor cleanup, not overlapping detail loads inside one cursor. The [finite ordered window example](../../examples/ordered-window/README.md) fills a small pending-result window only on demand, observes failure immediately, preserves input order, propagates a cooperative signal, and aborts/awaits remaining outcomes before releasing. Compare the same simulated detail reads with limit1 and a finite eager Promise.all control. A later ready result can wait behind a slow row; a failure is delivered at its ordered turn and a refill may occur before it is delivered. The application chooses the limit and owns data consistency, cancellation, other work and service/pool constraints. Prefer joins/batches when appropriate. No renderer prefetch, runtime type/API, dependency or version change.

**Evidence:** Six strict installed0.7.2 runs on Node18.20.8/24.24.0, 54 normal loopback GETs across sequential/window3/eager12, identical570B output SHA256 dcb81020f0c0bdf3aeafd708f1a818fefe0403874e22ba4b3fea43cddf3787af. Peak active and started-minus-yielded counts1/3/12. Node24 median shell2.8/1.5/2.7ms, first row82.8/82.0/93.1ms and complete512.4/309.8/93.2ms; Node18 shows the same tradeoff. These are local timer-simulated I/O measurements, not a database, transport memory or renderer performance claim. Direct paused reader held three prepared slots, next read started one, cancel aborted held job; shell-only no cursor. Later rejection while first held safely observed both discarded and delivered. Across six runs, 18 actual socket disconnects cancel all1/3/12 held tasks, no rows and one release; six committed202 late failure bodies contain three rows/no footer, one failed/two aborted; three HEADs per run no cursor. All live counts zero at release. Chrome156.0.8078.4/Playwright1.64.1 script-disabled browser verifies exact twelve text entries, footer/no markers for all modes; repeated browser receipts byte-identical. Final guide-only package repeats current invariant/browser receipt and historical trust, ordered composition, 50,000-row report and HTTP2 comparisons byte-exact. All205 strict core tests each Node18/24, packed typed consumers TS5.4.5/5.9.3. Same55 package paths; only docs/api-streams.md changes, final archive SHA256 2cb5b1dc600af2a31f58435c1fa736fb7f42c1eb6458ab3dda0349d30f82e696.

### Configurable generated viewport (0.8.0)

**Decision:** Let applications override the generated viewport content or omit that tag using `viewport: false` in renderDocument. The default literal and charset remain unchanged. Do not deduplicate authored head content or introduce broader document policy. Keep attribute escaping and trusted slot semantics, no dependency or export changes. WebKit's [safe-area guide](https://webkit.org/blog/7929/designing-websites-for-iphone-x/) gives a useful concrete edge-to-edge use case; zoom and interpreted viewport policy stay application-owned.

**Evidence:** [Installed document viewport comparison](../../bench/document-viewport/README.md), baseline 0.7.2 versus candidate 0.8.0 and native HTML in Chrome156 mobile/desktop JS-off. The previous duplicate works in this browser but emits two tags; override and own-head cases emit one. Omission uses the browser's 980px default layout in the tested 390px mobile context; cover uses 390px. Exact default markup, quoted hostile value isolation, async order and original error propagation tested; safe-area insets zero in emulation, no physical-device claim. Strict206 tests on Node18/24, packed TS5.4.5/5.9.3, both site mounts. No general speed claim.

### ASCII punctuation in custom element names (0.9.0)

**Decision:** Keep the ordinary tag validation and its fast path. For lowercase hyphenated custom tag names, allow ASCII underscore and dot in addition to the existing characters. Use a linear character-class check and separate hyphen requirement; do not widen the accepted character set to arbitrary native names or markup delimiters. This supports existing Web Components without raw whole-element markup. Direct h calls support dotted names; JSX intrinsic syntax supports underscores. The HTML parser assigns namespaces, and registration and interpreted values remain application-owned. No dependency, type declaration or export changes.

**Evidence:** [Installed custom element name study](../../bench/custom-element-names/README.md) compared the exact 0.8.0 baseline refusal, candidate and manual/native+Preact controls. Actual Chrome156 declarative shadow DOM hosts retained escaped text, attributes and form behavior; existing edited input/root identity retained on registry upgrade. Candidate sync/resolved/ordered exact1,401B, demand-gated progressive HTTP shell/final408/1,357B plus outer document, JS-off fallback. All ASCII code points and conservative malformed-name/refusal controls tested; no general sanitizer or registry grammar claim. Strict207 tests each Node18/24, typed source compiled unchanged but refused24 baseline runtime checks vs24 candidate passes, full packaged TypeScript suites and both docs mounts. Whole-render paired/A/A timings vary and no speed guarantee. Same55 package paths, only jsx.js, package.json and two Markdown files differ; final archive SHA256 dd09272238651affde04d056afc9d3b95a32dd551775313e8f91cf5227f7c278.

### Native positive tabindex diagnostics (0.9.1)

**Decision:** Correct only the optional positive-tabindex check. Consider own enumerable props in serializer order and the first potentially emitted case-insensitive tabindex attribute, skip omitted values and unknown accessors/object coercions, parse the known primitive string using HTML's integer-prefix rules and the signed reflected tabIndex range. Never pre-read a getter or coerce an object for this diagnostic. The browser owns the actual focus scope; no document-wide accessibility guarantee or serializer/type/dependency change.

**Evidence:** [Actual installed tabindex comparison](../../bench/tabindex-diagnostics/README.md), Chrome156 JS-off/real HTTP, 30 native button controls with six missed and ten spurious baseline diagnostics corrected to zero. Static5,705B and native28-stop Tab trace exact. Previously warning mode changed a stateful getter's emitted0→4 (one→three reads), object0→5 (one→two conversions) and threw on a Symbol; candidate enabled equals disabled output/read counts and browser trace. Actual sync/resolved/ordered5,586B and progressive6,040B digests exact; warnings16→12 each. Native manual and independent Preact controls agree. Strict210 tests Node18/24, full packed TS5.4.5/5.9.3 all modes, exact prior HTTP/2 and paused50k digest/demand, both existing Docs mounts. Opt-in timing varies across A/A/paired/reversed runs; possible diagnostic overhead, no speed claim. Default-off hook path unchanged, only optional a11y code, version metadata and two Markdown package paths differ; final archive SHA256 5b8f448d486f070265cefb1e64838ab0490f2a4551e7be7ddaa4caea56fa0a80.

### Native modal form confirmation (0.9.1, guide only)

**Decision:** Native form submission and modal state already work without a new renderer feature. [The dialog review recipe](../../examples/dialog-review/README.md) uses ordinary commandfor/show-modal, a POST form with a formmethod=dialog formnovalidate cancel submitter, reset, Escape, and an always-visible link to an ordinary form page. Dismissal preserves edits; reset restores server defaults. A dialog-only submitter outside a dialog does not navigate. Keep the editable modal outside a pending progressive status swap, and leave validation/security/state policy application-owned. No new API, dependency, runtime, package or version change.

**Evidence:** Actual installed0.9.1, Chrome156/Playwright1.64.1 JS-off and nonce swap, Node18.20.8 and24.24.0 server hosts (Node24 Playwright controller), identical browser receipts except server version. Manual native and same-authored-view Preact11.3/SSR6.8.4 comparator. Seven modal paths and ordinary fallback per host, native keyboard/AX labelled modal, invalid confirmation no request, cancel bypass/returnValue and retained edits, reset, Escape/focus return, exactly one real POST each (only confirm submitter, escaped text and CRLF wire). Negative cancel without formnovalidate is blocked; dialog method outside ancestor no navigation; duplicate quantity422. Sync/resolved/ordered exact1,490B (gzip686/br475 offline), gated progressive2,008B/skips client app script, draft input identity/value/focus retained; JS-off fallback works. Actual fresh matching per-response nonce. All24 strict typed compiler/host combinations, strict210 tests both hosts, prior HTTP2 receipt exact, paused50k historical byte/digest/demand. Package SHA2565b8f448d486f070265cefb1e64838ab0490f2a4551e7be7ddaa4caea56fa0a80 unchanged; no deployment or cross-browser/accessibility certification.

### Nested report preview (0.9.1, example only)

**Decision:** Keep the existing serializer and trust boundaries. Earlier inline SVG/MathML work covers ordinary namespaces, literal foreign attribute keywords, and document-wide reference IDs. A nested `srcdoc` preview adds another HTML parse, not a new escaping mode: build the trusted document using JSX text/attribute encoding, then pass the resulting string through the ordinary iframe attribute encoder. Use an empty sandbox and app-owned resource/CSP policy for the read-only report; no sanitizer or new renderer option. The [nested report example](../../examples/srcdoc-report/README.md) distinguishes this from passing raw data as an interpreted attribute.

**Evidence:** Installed 0.9.1, Node18.20.8/24.24.0, Chrome156/Playwright1.64.1. The separately authored native structure and same-view Preact11.3/SSR6.8.4 comparison preserved exact label text and attributes, HTML/SVG namespaces and 80-unit geometry, no inner scripts or unexpected elements. Both node hosts passed script-free sync/resolved/ordered, progressive whole-iframe swap, JS-off keyboard fallback and two inert negative controls. Outer-only quoting allowed the inert nested markup to parse; removing sandbox exposed the nested document to its parent. Sync/resolved/ordered 2,463B identical (gzip667/br535 offline), larger than the native2,109B and Preact2,203B controls with matched shells due to encoding differences; progressive2,999B with held fallback then IPC release, and two matching nonce scripts. No speed/security generalization. All24 strict compiler/host checks, both packed API checks and210 core tests per host passed; historical HTTP/2 and paused50k byte/demand checks exact. Fresh package SHA256 5b8f448d486f070265cefb1e64838ab0490f2a4551e7be7ddaa4caea56fa0a80, site inputs and package unchanged.

### Observe discarded fallbacks on synchronous Suspense child failure (0.9.2)

**Decision:** Keep synchronous child failures synchronous. The built-in Suspense already observes unused native fallback promises in other modes; a throw from its own renderChildren call skipped that cleanup. Catch only this failure, observe the fallback with the existing native-promise-only observer, and rethrow the exact error. No invocation of lazy getters/recovery or change to valid fallback requirements, renderer-owned cancellation, component-owned work, trust or typing. Failures before entering the built-in remain application-owned.

**Evidence:** [Installed HTTP comparison](../../bench/suspense-failure/README.md), strict Node18.20.8/24.24.0: five modes each, exact primary error and four app-owned complete500 responses plus one already-committed truncated200 with nested recovery failure. All10 baseline workers died on a deliberately released secondary fallback rejection, truncating a separate already-started HTTP response; all10 candidate workers survived and completed it, with zero lazy/getter access and one ordered cursor return. Valid42B buffered/ordered and503B progressive hashes unchanged. Two core regressions, strict212/212 both hosts,24 typed fixture runs and both complete package checks, existing actual Chrome156 stream checks, prior HTTP/2 and paused50k exact, both pinned Docs mounts (17 HTML files,769 local links/assets,354 fragments,31 GET/HEAD checks and404 each). Existing paired A/A/A-B/reversed timings varied, including a possible valid-path overhead; no performance claim. Same55 package paths, stream.js/version/reference/changelog only; +122 compressed bytes, 0.9.2 SHA2568e3777b2408476c0ad8be5b8d7e534c26816260284fb1b4e07539fbaef8bf466. No runtime dependencies, broad process-safety claim or deployment.

### Native example previews on the documentation site (0.9.2, source only)

**Decision:** Add three direct browser captures of the existing native dialog and sandboxed report, and put a short explanation and runnable guide link before the examples page's single inline image. The previous eight screenshots and their manifest remain unchanged. Receipt and report images are click-to-open, not additional eager images. Use the same existing report components with short fictional data on /preview, retaining the deliberately adversarial /sync verification route. Fix the dialog guide's stale archive filename by using the actual packed filename. No new site styling, app script, renderer dependency, version bump or hosted demo.

**Evidence:** [Exact native capture manifest](../../examples/screenshots/native-manifest.json), installed0.9.2 Node24.24.0, TS5.9.3, sandboxed Chrome156.0.8078.4/Playwright1.64.1. Page JS disabled; actual named native modal via keyboard, edited fields, one valid POST and rendered receipt, native sandboxed HTML/SVG with literal angle brackets and 80-unit bar/stock8. Images26,232B (390×600),15,173B (390×380),13,284B (680×350), total54,689B; two runs pixel files and receipt byte-identical, visually inspected. Actual previous adversarial browser receipt on0.9.2 exact and strict212 core tests passed. [Site gallery evidence](../../site/gallery-evidence.json): pinned Docs0.39.2 ae55d6d8423d23f1f807442c7e0b82aef8016616, both mounts17 HTML files/772 local links-assets/354 fragments/34 GET and HEAD byte checks and404. Four actual JS-off browser contexts (390×844/1280×720 times root/subpath), exact accessible alt/one screenshot request, no horizontal overflow, no page scripts, keyboard navigation to both local images, exact guide links pinned to reachable source snapshot3ad76df9f9feb72b648f0487247a55f9a21f3b59. The root example page's uncompressed HTML + single initially loaded PNG changes47,517→38,406B (−9,111B); CSS and other page costs excluded, not a page-speed claim. All three new image files are outside the npm package; exact0.9.2 archive SHA2568e3777b2408476c0ad8be5b8d7e534c26816260284fb1b4e07539fbaef8bf466. No physical phone, assistive-technology certification or deployment.

### Update the standalone documentation build tool to Lume Docs 0.44.0 (0.9.2, source only)

**Decision:** Pin the approved current generator e8300f1dec69554245530dbe413a21082b2dc560 instead of ae55d6d8423d23f1f807442c7e0b82aef8016616. The same actual SSR site, including the native gallery, builds unchanged. Keep static build and body search, no config/design/optional flag change, no request-time server, prerender, alternate Arabic search, logo or favicon enabled. The generator's separately vendored SSR moves0.7.2→0.8.0 with identical viewport defaults; both source closures and licenses match exact upstream commit files, and the existing Lume.js2.8.0 subset remains byte-identical. SSR runtime/package stays independent0.9.2.

**Evidence:** [Same-source installed proof](../../site/ADOPTION-044.md) and full receipt: both locked and independently packed installed CLIs produce all36 files byte-identical per root/subpath, eight actual previews each17 HTML/772 local links-assets/354 fragments/34 GET+HEAD/404, all35 declared pinned source files exist. Chrome156/Playwright1.64.1 JS-off136 reading-route snapshots,8 native gallery and8 enhanced search contexts exact, 160 keyed rows, keyboard Back retains seven results and selected focus, runtime-blocked fallback,24 scoped Axe scans no violations and identical narrow examples contrast incompletes. Actual controlled cold transfers36 page loads exact all encodings; root633,814/408,702gzip/408,247br static site bytes unchanged, search scripts21,204/8,453/8,617 unchanged, reading JS0. Four alternating build/check pairs per base mixed, no speed or memory claim. New generator archive292,420B SHA25685c9d0ad3d7e3fdcc1bbc745c9a54591259025e33b23a088e2fc370946ac901f; old282,627B SHA25624b50c8e6d0fde076038491e7691f4c20bcf20c6a42af7a13cf71242bed66190. Fresh SSR0.9.2 pack stays77,972B SHA2568e3777b2408476c0ad8be5b8d7e534c26816260284fb1b4e07539fbaef8bf466. No new runtime dependency, version bump or deployment.

### Mixed-direction native form and receipt (0.9.2, example only)

**Decision:** Existing root lang/dir and JSX attribute/child serialization are sufficient. Use an app-owned finite locale table, Intl display formatting, native bdi and dir=auto for unknown-direction data, and native dirname submission metadata to retain field direction on a receipt. Validate direction keywords/cardinality and use auto when absent; never infer language or authorization from direction. The [native locale recipe](../../examples/native-locale/README.md) compares real HTML and Preact and keeps the renderer, trust boundaries, site and package unchanged. No translation framework, new API or Unicode-spoofing/sanitization claim.

**Evidence:** Packed0.9.2, actual Node18.20.8/24.24.0 and sandbox Chrome156/Playwright1.64.1. Fourteen real browser contexts per host (English/Arabic × native, Preact11.3/SSR6.8.4, sync/resolved/ordered, progressive JS-off/on), identical receipts apart from server version. Known language links and locale root metadata, Arabic number/date and exact time attribute, native field directions switch ltr/rtl→rtl/ltr, keyboard native POST sends exact dirname metadata and Unicode/CRLF, receipt preserves escaped text and direction. Native bdi isolates ltr vs span inherited rtl; omitted dirname falls back to auto, explicit fixed rtl retained, tampered/duplicate metadata422, required validation no POST. Progressive shell held and two matching nonces, same input node/focus and data. Sync/resolved bytes1212/1309 per locale exact, ordered1173/1270, progressive1730/1854, offline compression recorded without ranking. Actual unedited390×640 RTL screenshot22,545B reproduced byte-identically on both hosts, visually inspected. Strict212 tests both,24 typed compiler/host checks, prior HTTP/2 receipt and paused50k digest/demand exact. Package0.9.2 SHA2568e3777b2408476c0ad8be5b8d7e534c26816260284fb1b4e07539fbaef8bf466 unchanged; no site input or runtime dependency change, no physical-device/AT certification.

### Fail a repeated asynchronously revealed array (0.9.3)

**Decision:** A finite render tree may share arrays across siblings, but repeatedly resolving the same array in an active asynchronous path is invalid. Reject that branch with a TypeError; preserve root/child escaping, native promise observation, response commitment and ordered cleanup. Keep weak path-local membership to avoid retaining resolved child arrays through application-owned never-settling promises. No global state, new API, dependency, general cycle detection or resource cap.

**Evidence:** [Async-array HTTP and cost proof](../../bench/async-array-cycle/README.md) on installed Node18.20.8/24.24.0. Eight malformed baseline workers externally stopped at200ms with independent requests incomplete; eight candidate workers reported TypeError and completed independent requests, observed late sibling rejection, one ordered return/no completion and one progressive recovery after a held shell. Valid shared/deep bytes279/292/753 exact. First strong-path prototype rejected for retention/cost; weak path matches baseline in optional GC probe. Frozen nine paired workloads exact, refined cost gate not triggered, possible throughput overhead (grouped report wall -4.7/-14.1%), no speed claim. Strict217 tests each host, full packed TS5.4.5/5.9.3 closure,24 typed matrix checks, historical HTTP2 and paused50k digest exact. Both pinned site bases17 HTML/775 links-assets/357 fragments/34 GET+HEAD/404. Pack78,670B SHA256b3e374d57a6d5ab6f003e8c80cbc46f2395265bf38976cdd8e8f6f7fa7db7cf4, no type or runtime dependency changes.

### Profile async-array path cost without weakening the check (0.9.3, research only)

**Decision:** Retain the approved weak ancestry implementation. A small private dispatch alternative removes per-tracked-list callback closures but does not meet the predeclared whole-render improvement gate. No new API, package, version or runtime change.

**Evidence:** [Installed async-array cost study](../../bench/async-array-cost/README.md): Node18/24 grouped-report sampled self-attribution to resolvedArrayPath only0.9/1.0%; six randomized balanced A/A, A/B and reversed B/A pairs per workload per host, exact digests. Grouped wall/CPU Node18 -1.6/+0.5% and +3.8/+0.2%, Node24 -0.9/-8.2% and -8.3/-0.7%; none meets both10% improvement gates. Static Node18 CPU +15.9/+17.0%; noisy controls and sampled end-heap variation preclude speed/memory claim. Both installed archives reproduce prior eight actual HTTP checks; candidate217 strict tests each host; cross-realm, callback arity, skipped lazy work and weak cancellation probe unchanged. The candidate patch and measured evidence are research only. Exact approved pack78,670B SHA256b3e374d57a6d5ab6f003e8c80cbc46f2395265bf38976cdd8e8f6f7fa7db7cf4 stays unchanged.

### Independent optional note in an ordered report (0.9.3, example only)

**Decision:** Use native navigation, not a nested renderer stream. A normal sequenceResponse shell can contain a titled sandboxed same-origin iframe to a small optional, independently authorized read-only document and keyboard-reachable direct link. Its request, CSP/status and cleanup are distinct from the long ordered cursor. A required same-DOM region may instead belong in an ordinary ordered closing callback or in a separate progressive Suspense page with explicit browser-script rules. Do not splice generated progressive markers/streams into an ordered child.

**Evidence:** [Installed native composition example](../../examples/independent-summary/README.md), actual Node18/24 and sandboxed Chrome156/Playwright1.64.1,24 typed combinations, 14 browser contexts and6 direct HTTP cases each host with receipts identical except host. Native HTML/Node async generator and Lume240-row report both show early shell plus independent note request, both completion orders, one visible row before held rest, escaped text, note503 leaves main200 complete, late row failure truncates main200 while note already completed, CSP frame-src none blocks frame but keyboard direct link works, browser close aborts note and returns/releases cursor once. Bare sequence pull/cancel verified, HEAD no work, no scripts. Normalized main19,300B exact; actual two-body offline compression and known URL/format differences recorded, no universal transport/speed/a11y/security claim. Strict217 each host, all installed TS checks, historical HTTP2 and paused50k exact, both Docs mounts passed. Fresh package0.9.3 SHA256b3e374d57a6d5ab6f003e8c80cbc46f2395265bf38976cdd8e8f6f7fa7db7cf4 byte-identical; no new dependencies or runtime API.

### Native machine values versus localized display (0.9.3, example only)

**Decision:** Use native datetime-local and number inputs with machine strings, not Intl display strings or React-style props. The browser normalizes valid local date/time values, rejects invalid offset-bearing/localized number attributes, enforces native step constraints and submits its entry list; server timezone resolution, finite allowed slots/quantity policy, availability and re-render validation stay app-owned. The [machine form values recipe](../../examples/machine-form-values/README.md) is a focused no-JS adoption example beyond existing locale-display and form-ownership recipes, not a new API or scheduling service.

**Evidence:** Actual installed0.9.3 Node18.20.8/24.24.0, Chrome156/Playwright1.64.1, eight JS-off contexts per host (native, sync, resolved, ordered × two locale/timezone pairs), 24 named clean/malformed/hostile checkpoints each. Same browser DOM/FormData and native POST: valid space/seconds local value normalizes to T/minutes, numeric1.50 remains distinct from displayed1,50; no timezone conversion claim. Both step mismatches block submission, valid unavailable slot422 retains fields, correction200; offset/comma negative values empty, escaped hostile quotes and textarea markup remain text. Four direct HTTP route groups verify server validation and metadata; receipt bodies456B exact. Both hosts' recorded evidence identical except version. Strict217 each, full packed TS5.4.5/5.9.3 and24 typed combinations; previous HTTP2/paused50k exact and both Docs mounts17 HTML/775 links-assets/357 fragments/34 GET+HEAD/404. Fresh package78,670B SHA256b3e374d57a6d5ab6f003e8c80cbc46f2395265bf38976cdd8e8f6f7fa7db7cf4 byte-identical. No runtime, deps, API, version or site input change; no browser breadth/security/AT guarantee.

### Correct app-side exact decimal quarter validation (0.9.3, example only)

**Correction:** Independent review found the machine-form-values example's Number conversion accepted five forged high-precision values just outside the exact bounds or between quarter units. Compare the bounded decimal digits directly; optional fractional digits, leading/trailing zeros, exact quarters 0.25 through 5. No signs, exponents, commas or rounding. The renderer and browser behavior are unchanged.

**Evidence:** [Frozen exact decimal HTTP controls](../../examples/machine-form-values/decimal-check.mjs), 33 inputs (13 valid/20 invalid) × four routes × both actual Node18/24 hosts per phase. Five wrong baseline accepts per route become422 (40→0 overall);224 other response digests byte-identical, including legal leading/trailing zeros and bounds. Both hosts produce the same receipts apart from host version. Existing browser and typed evidence remains unchanged; exact package0.9.3 SHA256b3e374d57a6d5ab6f003e8c80cbc46f2395265bf38976cdd8e8f6f7fa7db7cf4. No app booking, runtime/API/version/dependency change.

### Same-origin native SVG sprite reuse across pages (0.9.3, example only)

**Decision:** Existing native SVG markup and namespace-sensitive attributes suffice. For stable repeated artwork, a versioned trusted same-origin sprite can be reused through inline SVG use/href; legacy xlink:href is a literal deprecated spelling, not a React prop mapping. Keep textual labels and outer accessible names, permit the asset explicitly in CSP when appropriate, and use a shared inline symbol set when cold-page simplicity matters. The [external sprite example](../../examples/external-svg-sprite/README.md) is distinct from existing inline SVG/MathML, unique-ID and srcdoc proofs; no new renderer API or URL sanitizer.

**Evidence:** Installed0.9.3 Node18/24, actual sandboxed Chrome156/Playwright1.64.1,16 JS-off contexts per host (native/sync/resolved/ordered × inline/external/migration/blocked), exact receipts except host. Normalized native/SSR HTML exact; seven use bounding boxes and measured RGB colors, keyboard link, informative outer title, href and xlink namespace/precedence, camelCase negative, CSP blocked asset zero geometry/fetch and retained text. One cold GET and zero next-page GET in the tested browser per external route. Strong shared-inline baseline sync cold1935/509/373B raw/gzip/br vs external2010/604/452; two-page body totals3870/1019/746 vs3664/992/721 with observed one sprite GET, offline compression, headers excluded. No universal cache, cross-origin, speed, security or AT claim. Strict217 each, full packed TS5.4.5/5.9.3 and24 typed matrix, HTTP2/paused50k exact, both Docs mounts17 HTML/775 links-assets/357 fragments/34 GET+HEAD/404. Fresh pack78,670B SHA256b3e374d57a6d5ab6f003e8c80cbc46f2395265bf38976cdd8e8f6f7fa7db7cf4 byte-identical, no runtime/types/dependency/version change.

### Accept readonly native child arrays and tuples (0.10.0, declarations only)

**Decision:** A finite stable readonly child array is already renderer input; stop requiring mutable containers or casts at the type boundary. Widen the recursive Child array member and renderChildren input, allow readonly JSX list/tuple inputs while preserving required shape, narrowed members and mutable normalized component children. The public read-side union expands, so an explicit mutable-array union may need to accept readonly Child[]; minor0.x version for compatibility. No runtime, generic direct inference or provider semantics change.

**Evidence:** [Frozen installed before/after proof](../../bench/readonly-children/README.md): TS5.4.5/5.9.3 classic/automatic/development JSX, NodeNext/Bundler,18 legitimate diagnostics each of12 configs→0; all24 runtime executions per phase on Node18/24 exact, frozen nested/promise, async normalized slot mutation, generic callback readonly tuple, sequence and resolved bytes,15 negative controls preserved. Additional annotated Component tuple/list/spread successes and four shape negatives in both packed checks. Read-side old mutable union rejects after widening, readonly migration passes. Pre-existing TS5.4 mixed-classic React18 diagnostic byte-identical baseline/candidate; both pass separate config, all16 actual supported TS5.4 coexistence configs baseline and candidate, all16 original TS5.9 mixed configs candidate (React18/19, Preact, Hono; no global leakage claim beyond tests). Strict217 each host, historical HTTP2/paused50k exact, both pinned site mounts17 HTML/777 links-assets/359 fragments/34 GET+HEAD/404. Final pack79,198B SHA2568bd73fd59e1982b742cd0055fb59a1d1a7aa60d998f3dbb15d95d992bf34950c; same55 package paths, all13 runtime source files byte-identical, declaration+docs/version only. No new runtime deps, browser change, publication or performance claim.

### Constrain newly accepted readonly JSX shapes after review (0.10.0, declarations only)

**Correction:** The first 0.10.0 candidate was blocked because nested rows and tuples with filtered slots newly type-checked readonly but could fail once the existing factory normalized them. Preserve original mutable/already-readonly branches. Broad Child[] still accepts recursive readonly inputs; newly accepted narrow readonly lists require compatible flat stable leaves, and readonly tuple positions must survive normalization. Fixed optional tuples accept full stable positions or one provably safe omitted suffix; ambiguous intersections and filtered/array/unknown/any slots are conservatively refused. TS5.4's impossible primitive/array intersections need a narrow exception to retain safe annotated tuples, while actual object array/thenable slots remain refused. No runtime or new API/semver expansion.

**Evidence:** [Independent review correction](../../bench/readonly-children/shape/README.md) and exact installed0.9.3/blocked0.10.0/corrected0.10.0 matrices: six unsafe readonly shapes per12 compiler configs baseline reject→blocked accept→corrected reject (72 incorrect accepts removed), all six actual TypeErrors when deliberately emitted on both hosts. Nine conservative controls per config restored and ten valid controls exact outputs, original216 legitimate diagnostics still0, all original negative/read-side/annotated checks retained. The stricter intermediate rejected safe TS5.4 annotated tuples and was discarded; omitted annotated optional suffix may remain refused, full safe tuple works. Final both packed TS suites, strict217 each host, all32 provider supported configs again, prior HTTP2 and paused50k exact, both Docs mounts17 HTML/777 links-assets/359 fragments/34 GET+HEAD/404. Final unpublished0.10.0 pack80,073B SHA256e8a66feffab16de1b49163a351f9a8edce8fec9513a2f1f39c392ef410ce3bcb. Same55 package paths, all13 runtime files exact, only declaration/API guide/changelog change from blocked candidate. No runtime, dependency, browser, publish or version change.

### Keep opt-in click diagnostics aligned with emitted handlers (0.10.1)

**Decision:** The existing div/span click warning should recognize ordinary ASCII-case HTML names and own enumerable string onclick props. It must not read accessors, coerce ignored event values or diagnose absent inherited/non-enumerable values. Reuse the existing tabindex key enumeration; the first possible accessor is unknown. Retain the existing prompt for empty strings and authors using custom roles; no new label/role/keyboard heuristic, no claim of side-effect freedom for arbitrary Proxy traps or warning callbacks. Native buttons, normal renderer and trust semantics stay unchanged.

**Evidence:** [Frozen installed 33-case matrix](../../bench/click-diagnostics/README.md) baseline0.10.0 vs0.10.1, Node18/24 and sandboxed Chrome156/Playwright1.64.1 (observer Node24), sync/resolved/ordered on/off. Seven missed/three false warnings become zero, three extra getter reads removed, two actual parsed onclick values no longer change with diagnostics enabled. All candidate output exactly matches baseline disabled (1,634B, same digest). Fixed local native/SSR listener controls show actual AX button name/role, Tab/Enter and pointer behavior; the hostile corpus is inert with script-src none and JavaScript disabled. Both host receipts repeat exactly. Optional module3,900→4,485B, gzip1,519→1,640B; noisy paired A/A and reversed whole-inventory results, no speed claim. Strict221 each, both packed TS suites, HTTP2/paused50k exact, both Docs mounts17 HTML/779 links-assets/361 fragments/34 GET+HEAD/404. Final0.10.1 pack80,399B SHA256d82048e112e5cfcf7171015772d033ee96add7d1e2b955523a43c6c744ef36ca, identical55 package paths, only optional module/package metadata/API guide/changelog changed. No dependency, type, default-renderer, browser runtime or deployment change.


### Synchronous iterator factories (0.12.0)

**Decision:** Accept Iterator as well as AsyncIterator in the ordered stream declarations. The existing implementation already awaits each next() result and handles synchronous return(); require an explicit synchronous factory as before, retain typed mapper inference and require a mapper for non-child values. Do not automatically detect iterable roots or promise-of-iterator factories. A native source declared as Iterator<unknown> is deliberately still unknown; the application validates its data. Synchronous producers may block the event loop. Only the two malformed-iterator diagnostic messages change in runtime code.

**Evidence:** [Installed synchronous cursor and TypeScript checks](../../evidence/releases/0.12.0.md). Actual 0.11.3 refused four diagnostics per TS5.4.5/5.9.3 on ordinary list, typed generator and native SQLite iterator code; 0.12.0 accepts the same source with validated unknown SQLite rows, runtime output identical even from baseline-emitted JS. Node22.24.0 and24.24.0 use real SQLite StatementSync.iterate(): unread and shell-only sources unopened; after first demand active native cursor prevents DROP TABLE, cancellation or mapper failure releases it, normal completion renders all3 in order and permits DROP. Loopback output354B gzip238/br175, no scripts; no browser or speed claim. All243 strict core each Node18.20.8/20.20.2/22.24.0/24.24.0, thirteen shipped JS100% each metric, actual packed consumers both compilers, both pinned Docs mounts17 HTML files797 links/assets379 fragments34 GET/HEAD checks and404. Package55 paths same,81675B(+496), archive SHA2567c265e6003fbb64127dd258f8e5cb0554fbf0c0b832b00e2e61877216c6f2333. No runtime dependencies or publication.

### Descriptive iframe titles (0.12.1)

**Decision:** The optional accessibility plugin now recommends a descriptive title for known missing, bare or whitespace-only iframe title attributes, using the first potentially emitted case-insensitive attribute. Do not inspect a getter or coerce an object ahead of rendering. Keep the recommendation from WCAG technique H64 distinct from computed accessible names and from conformance assessment; an aria-label or referenced label does not remove the title recommendation. Leave default rendering untouched.

**Evidence:** [Installed archive and real Chromium accessibility tree](../../evidence/releases/0.12.1.md). In 23 fixtures, seven known cases with empty browser names now warn; NBSP also warns under the documented JavaScript whitespace heuristic. The rendered HTML and every observed browser title, name and role are unchanged. Getter and conversion counts remain one each per render. 246 strict tests on Node18/20/22/24, all 13 shipped modules100% for each coverage metric, both packed TS suites and both docs mounts pass. Same 55 package paths; 82,097B (+422); no client JS, user-agent detection, new export or dependency, no speed claim.

### Synchronous cancellation inside an ordered mapper (0.12.2)

**Decision:** Retain the original input until a mapper returns. If that invocation synchronously stops the stream, observe its original and replacement values together through existing best-effort promise cleanup. Do not add an observer to the normal mapping path or change the raw-value mapper contract. A mapper owns an ignored, delayed or independently rejected promise input, just as with native Array.map or Iterator.map. Attach a handler immediately or return/await it. No general automatic Promise-brand detection or getter traversal.

**Evidence:** [Installed four-host strict matrix and ordinary mapper controls](../../evidence/releases/0.12.2.md). Two previously fatal cases per host (8 total) now exit cleanly; all 48 other edge outcomes unchanged. 18 native and ordinary mapper ownership controls match exactly before/after; a shared promise is observed once, unused getters stay unread, abort reason and cursor return are preserved. Existing 50,000-row output3,077,887B gzip261,008/br110,348,50,002 chunks identical; reversed timing evidence mixed (+8.35% / −5.84% median paired, A/A+10.93%), no speed claim. 246 strict tests each Node18/20/22/24; all13 modules100% across four metrics, both installed TS suites and docs mounts pass. Archive82,370B (+273) same55 paths, no new runtime dependencies or public release.

### Child history on synchronous plugin failure (0.12.3)

**Decision:** Track original, flattened and returned child collections only when element plugins are registered. One shared best-effort cleanup on synchronous failure observes all received collections without starting unconsumed lazy thenables or reading unused accessors. A successful replacement is still plugin-owned; do not observe removed child promises on the ordinary success path or promise coverage for in-place mutation, unreturned values or delayed asynchronous failures. No plugin-free history allocation, no change to existing hook order/property access.

**Evidence:** [Installed failure audit, regression and size/timing receipts](../../evidence/releases/0.12.3.md). Five distinct failure paths across four Node hosts changed from 20 strict process crashes to zero, 24 other control outcomes unchanged, all audit output strings identical. Combined regression observes three distinct custom species once each, leaves lazy/native-then/array getters unused, preserves exact error and a,b,c hook order. Final 10 strict regressions each supported Node,247 core tests each Node18/20/22/24, all13 JS modules100% all metrics, both installed TS suites and docs mounts pass. Same55 paths and82610B archive (+240). Installed 100-row HTML5666B gzip628/br312 identical. No consistent plugin-free penalty; replacement benchmark +28.34% first comparison, +6.40% reverse vs +6.46% baseline A/A; optional history bookkeeping may cost work, no speed claim. Tiny minified plain server bundle6173→6219 B, gzip2733→2765, Brotli2463→2484; output unchanged, no client JS/dependency. No release or deployment.

### Native disclosure panels (0.12.3 recipe)

**Decision:** Use existing HTML details/summary markup for ordinary independent and named exclusive disclosure groups; no new API or client runtime. Keep group names unique within the same tree, emit at most one initial open per group, and prefer independent panels for comparisons. Keep disclosure controls stable while later content streams.

**Evidence:** [Installed 0.12.3 example, real Chromium keyboard/accessibility and size proof](../../evidence/releases/0.12.3/native-disclosures/README.md). TS5.4.5/5.9.3 NodeNext/Bundler accepts ordinary name/open. Chrome156 JS disabled and CSP script-src none: Space/Enter verify independent and exclusive behavior; same-name negative across sections collides; all open states and focused summary unchanged when ordered response releases held status. 19 unique IDs, four real links200 and404; 2302B buffered (gzip927/br655),2312B streamed (gzip939/br666), no client scripts. Actual screenshots and raw receipts retained separately. No new package/version or broad browser/AT claim.

### Promise-like component results (0.13.0)

**Decision:** Change ComponentResult from Markup | Promise<Markup> to Markup | PromiseLike<Markup>; Element and Component continue using the same broad result type, and direct generic factories preserve ReturnType<F>. String-tag and Fragment RenderedElement remain the native Promise union. Do not change runtime thenable resolution or introduce a special component API. Broad existing annotations no longer promise catch/finally after markup narrowing: await or Promise.resolve normalizes the result, and satisfies Component<Props> preserves a native async function's precise inferred return. This is a minor type contract change, not a claim of universal source compatibility.

**Evidence:** [Exact installed TypeScript and emitted comparison](../../evidence/releases/0.13.0.md). TS5.4.5/5.9.3 × NodeNext/Bundler × production/development/classic JSX:15 baseline diagnostics→0 each;12 matched emitted JS hashes,16 literal outputs/15 then invocations identical. Actual emitted fixtures run on Node18/20/22/24 across both packages (96 executions) and48 candidate negative/native/compatibility checks. Old broad native alias control0→2 intentional catch diagnostics, native generic inference unaffected. All247 core tests on all four versions, all13 runtime JS modules100% and exact59,059 bytes, both installed package suites and docs mounts verified. Package82,951 B (+341),55 paths unchanged, only metadata, guide, changelog and index declaration differ. No runtime/dependency/client payload change or speed claim. No main/tag/release.

### Setter-only omission in optional diagnostics (0.13.1)

**Decision:** For alt/href presence, first emitted tabindex and first emitted onclick checks, distinguish an ordinary setter-only descriptor (read returns undefined; serializer omits it) from a genuine getter (unknown until serialization). Continue past setter-only spellings, keeping existing unknown-getter behavior and the same first-emitted rule. No change to default rendering, attribute access timing, heuristic scope or public API. The lang/title checks already follow this distinction.

**Evidence:** [Frozen installed 38-case Chrome156 diagnostic matrix](../../evidence/releases/0.13.1.md): nine missed expected advisories corrected, total9/18→18/18,29 other case outcomes unchanged; actual HTML5874B gzip975/br748 and complete browser AX/DOM/first9 Tab receipt byte-identical; getter reads14 unchanged, setter writes0, unused hidden getter reads0. Missing href remains a valid possible placeholder rather than a conformance verdict; actual onclick observed but not executed. 250 strict tests each Node18/20/22/24,13 shipped modules100% all metrics, both installed TS suites and docs mounts pass. Package83,200B (+249),same55 paths, only optional module/version/guide/changelog. No runtime dependency, client payload or speed claim.

### Native cross-document view transitions (0.13.1 recipe)

**Decision:** Use existing same-origin links and CSS opt-in rather than a client router or new renderer API. Name one shared decorative image, avoid a whole-page crossfade, and use a reduced-motion media query. Navigation remains useful if the browser skips the transition.

**Evidence:** [Installed 0.13.1 real-browser proof](../../evidence/releases/0.13.1/native-page-transitions/README.md). Chrome156 with JavaScript disabled and strict same-origin CSS CSP: two viewports, three ordinary navigation actions each, six named animation starts and zero root animations. Four reduced-motion/non-opt-in controls had zero animation starts, ordinary keyboard focus and correct routes. Actual screenshots retained. Five 200 responses and one 404; zero client scripts. No package, runtime, API or version change; no general browser or performance claim.
