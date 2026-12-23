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

### Resume here

Fetch the existing `evolution/standalone-ssr` head and verify its SHA and
clean status. Keep follow-up checkpoints on this branch. No PRs, tags,
publication or deployment. Recheck the registry before a new milestone.
Update this log and CHANGELOG only for verified work.

1. **Cancellation and request isolation.** Start in test/stream.test.js with
   controlled promises. Cancel a reader before shell, after shell and during
   a rejected boundary. Release each pending task and assert no late enqueue,
   logging for abandoned work or unhandled rejection. Interleave two streams
   plus a nested render and prove markers, props and errors stay local.
   The current eager stream has no cancellation hook or backpressure policy.
2. **Progressive rendering constraints.** Test disabled scripts, strict CSP,
   failed parents, marker collisions and restricted HTML contexts with parsed
   DOM fixtures. Compare fully buffered behavior and nonce support before
   changing the public API. Keep request values out of global plugins.
3. **Runtime parity.** Run the packed example and Fetch response assertions
   on a non-Node runtime. Keep development tools outside the runtime package.
