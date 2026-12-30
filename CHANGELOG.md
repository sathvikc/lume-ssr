# Changelog

All notable changes to Lume SSR are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). While the major version is 0, a minor version can change public behavior and a patch version is compatible.

Versions 0.1.0-alpha.1 through 0.13.1 were reviewed development milestones and were never published to npm. 0.13.2 is the first release of the standalone line published to npm, under the `next` tag. The older 1.0.0 package on npm predates this line and is not covered here.

## [Unreleased]

## [0.13.2] - 2026-12-29

### Fixed

- **Fetch responses** now preserve status, status text and headers supplied through inherited or non-enumerable properties in both `htmlResponse` and `sequenceResponse`, including cache and content security policies.

### Documentation

- **Response guide says which init fields are forwarded:** `htmlResponse` and `sequenceResponse` pass only status, status text and headers to the `Response` they build, as they have since 0.2.1, so platform fields such as Cloudflare's `cf` are ignored. Build the response from `renderToStream` when you need them.

## [0.13.1] - 2026-12-28

### Fixed

- **Accessibility warnings:** Treat setter-only alt, href, tabindex and onclick attributes as omitted, rather than as unknown getter values. Later emitted spellings are checked normally, with no change to rendered HTML.

## [0.13.0] - 2026-12-28

### Changed

- **Component types:** Accept promise-like markup results in JSX and direct factories, matching the existing runtime. Broad ComponentResult, Element and Component returns can now contain a true PromiseLike; use await or Promise.resolve to handle catch/finally. Native element helpers and inferred native async function results are unchanged.

## [0.12.3] - 2026-12-28

### Fixed

- **Plugins:** Preserve original and returned child collections for best-effort promise cleanup if a later hook or synchronous render step throws. Successful replacement behavior is unchanged.

## [0.12.2] - 2026-12-28

### Fixed

- **Ordered streams:** Observe an abandoned mapper input as well as its replacement when the mapper synchronously cancels or aborts the stream. Ordinary mapper-owned values are unchanged.

## [0.12.1] - 2026-12-28

### Added

- **Accessibility warnings:** Recommend a non-empty iframe title when the first emitted title is missing, bare or whitespace-only, without pre-reading getters or coercing unknown objects. This title recommendation is not an accessible-name audit.

## [0.12.0] - 2026-12-28

### Added

- **Ordered streams:** Type synchronous iterator factories directly in renderSequence and sequenceResponse, without an async generator wrapper. Existing runtime demand, rendering and cleanup are unchanged; stand-ins typed as typeof either helper must now accept both Iterator and AsyncIterator. Invalid factories report that an iterator is required.

## [0.11.3] - 2026-12-27

### Documentation

- **Documentation:** Find examples by task and tell current renderer guidance from old proposals. There are no runtime, API or type changes.

## [0.11.2] - 2026-12-27

### Fixed

- **Array rendering:** Observe already-started native promises in a failed renderArray list when traversal throws synchronously, preserving the original error and leaving unused lazy inputs untouched.

## [0.11.1] - 2026-12-27

### Added

- **Accessibility warnings** now recognize missing or empty language on HTML elements using the first emitted `lang` attribute regardless of casing, while leaving getter evaluation to the renderer.

## [0.11.0] - 2026-12-27

### Changed

- **Types:** Accept readonly data arrays and tuples in renderArray without copying. Existing callback types and synchronous or asynchronous results are unchanged. Stand-in implementations typed as typeof renderArray should accept readonly T[] as well.

## [0.10.1] - 2026-12-27

### Fixed

- **Accessibility warnings:** Detect string click handlers on div and span regardless of HTML name casing, without reading accessors or warning on omitted inherited or non-enumerable properties.

## [0.10.0] - 2026-12-27

### Changed

- **Types:** Accept readonly child arrays and safe JSX input tuples, including asynchronous children, without copying or casting. Narrow component props do not newly accept readonly shapes whose positions would change during normalization. JSX component children still receive a mutable normalized array. The public Child union now includes readonly arrays, so callers reading a child into an explicitly mutable array union may need to widen that type. Runtime unchanged.

## [0.9.3] - 2026-12-27

### Fixed

- **Async array cycles:** Reject a repeated array along the same asynchronous render chain instead of continuing to resolve it indefinitely; shared sibling arrays still render normally.

## [0.9.2] - 2026-12-27

### Fixed

- **Suspense failure cleanup:** Observe unused fallback promises when child rendering fails synchronously, preserving the original error without starting lazy fallback work.

## [0.9.1] - 2026-12-27

### Fixed

- **Accessibility warnings:** Check positive tabindex using the first emitted HTML attribute and native integer parsing, without reading accessors or coercing objects before rendering.

## [0.9.0] - 2026-12-26

### Added

- **Custom elements:** Accept lowercase hyphenated names containing ASCII underscores and dots while retaining the existing tag-name validation and escaping.

## [0.8.0] - 2026-12-26

### Added

- **Document viewport:** Override or omit the generated viewport meta tag without replacing the document shell; the default markup is unchanged.

## [0.7.2] - 2026-12-26

### Fixed

- **Style objects:** Serialize the CSSOM cssFloat alias as the native float declaration; other CSS names and value handling remain unchanged.

## [0.7.1] - 2026-12-26

### Fixed

- **Accessibility warnings:** Detect omitted alt, title and href values in dynamic props and respect HTML name casing without changing rendered markup.

## [0.7.0] - 2026-12-26

### Changed

- **Native JSX form attributes:** Accept empty strings and canonical attribute-name strings for checked, disabled, required, readonly and selected, in addition to existing boolean props; rendering is unchanged. Code reading these attributes from HTMLAttributes must now handle strings, including the empty string (which means present).

## [0.6.2] - 2026-12-26

### Changed

- **Automatic JSX keys:** Reject components that require the special key prop in automatic JSX; use an ordinary named data prop. Classic and direct calls and renderer output are unchanged.

## [0.6.1] - 2026-12-26

### Changed

- **JSX children types:** Reject scalar-only component children declarations in JSX and accept a single compatible member of ordinary typed arrays, including array props declared through Component; use array-based children or a named scalar prop when migrating. Rendering behavior is unchanged.

## [0.6.0] - 2026-12-26

### Added

- **Ordered responses:** Compose a Fetch response or Web Stream directly from a typed data cursor with lazy opening, row and completion callbacks, preserving demand, child escaping and cooperative cancellation.

## [0.5.2] - 2026-12-25

### Fixed

- **Ordered streaming:** Preserve Unicode characters split across adjacent rendered fragments without pulling ahead.

## [0.5.1] - 2026-12-25

### Fixed

- **Ordered streaming:** Preserve the original iterator or cleanup error when discarding an already-started child, handle callable next methods without relying on their call property, and leave normal iterator completion and cancellation intact.

## [0.5.0] - 2026-12-25

### Added

- **Ordered streaming:** Render a cooperative async iterator one fully resolved fragment per Web Stream pull with `renderSequence`, explicit child escaping, and request cancellation. Existing renderToStream and Suspense behavior is unchanged.

## [0.4.0] - 2026-12-25

### Added

- **TypeScript:** Import named stream, response and document options and slot types for reusable helpers, without changing runtime behavior or the existing required-prop checks.

## [0.3.8] - 2026-12-24

### Fixed

- **Cancellation:** Do not consume unused lazy results when a root component synchronously aborts or a registered recovery aborts or cancels before returning. Already-started application work remains the application’s responsibility.

## [0.3.7] - 2026-12-24

### Changed

- **Progressive rendering:** Reject registered swap markers inside incompatible form, text-only and inert element contents instead of silently emitting an unusable replacement. Move Suspense outside the whole element or render it resolved.

## [0.3.6] - 2026-12-24

### Fixed

- **HTML attributes:** Preserve explicit writing-suggestion booleans and accept native hidden, editing, dragging and spellcheck keywords in typed JSX.

## [0.3.5] - 2026-12-24

### Changed

- **Escaping:** Long text with sparse HTML entities can render faster without changing escaping rules or the output.

## [0.3.4] - 2026-12-24

### Documentation

- **Documentation:** Shorter introduction, focused API pages, clearer example navigation and one set of repository writing rules.
- Add a packed Node SQLite list example: bound SQL parameters, independently absent stock, synchronous driver limits and cooperative HTTP disconnect cleanup. No renderer, dependency or API changes.

## [0.3.3] - 2026-12-24

### Fixed

- Keep earlier promises observed when a later array getter fails during async rendering. The error rejects the list and can be handled by its Suspense boundary.
- Avoid starting lazy thenables in skipped stream roots and unused fallbacks. Preserve the original validation or abort error.
- Serialize `WebkitLineClamp`, `webkitBoxOrient` and other camel-case WebKit style keys with the CSS `-webkit-` prefix.

## [0.3.2] - 2026-12-24

### Fixed

- Serialize boolean `translate` and `autocorrect` with their native HTML keywords, including false values that override inherited defaults.

## [0.3.1] - 2026-12-24

### Changed

- Expand packed-consumer portability checks to direct TypeScript calls, classic JSX and native Fetch metadata.

### Fixed

- Reject invalid Fetch response statuses and reason phrases before invoking a component, including on Bun.

## [0.3.0] - 2026-12-24

### Added

- Compose nested arrays and promises in document head, body and script slots without separators or promise strings. Existing string slots and document defaults are unchanged. Metadata policy stays with the application.

## [0.2.1] - 2026-12-24

### Changed

- Validate HTML response status, status text and headers before invoking a component. Invalid responses no longer start work. Use a native null-body Response for 204, 205 and 304.

### Documentation

- Add a packed-consumer Hono integration recipe with HEAD handling and script-free HTML.

## [0.2.0] - 2026-12-24

### Added

- Add optional `htmlAttrs` and `bodyAttrs` to `renderDocument` for direction, themes and layout attributes. Existing output and defaults stay unchanged; the usual attribute escaping applies.

## [0.1.1] - 2026-12-23

### Documentation

- Add a static documentation-site example that consumes the packed renderer. It validates Markdown links, handles nested paths, and uses typed JSX for the layout.
- No changes to the renderer, types, exports or runtime dependencies.

## [0.1.0] - 2026-12-23

### Documentation

- Make the README, guides and examples easier to follow.
- Consolidate coding instructions in AGENTS.md.
- Use 0.x versions for reviewed development milestones; no renderer changes.

## [0.1.0-alpha.12] - 2026-12-23

### Changed

- Direct typed rendering and JSX factory calls reject missing required component props and incompatible values. Preserve explicit props type arguments, optional props, trusted pre-rendered values, and scoped JSX compatibility. The declarations require TypeScript 5.4 or newer.
- No runtime changes, exports or dependencies.

## [0.1.0-alpha.11] - 2026-12-23

### Fixed

- Independently reviewed cursor cleanup: explicit cancellation during synchronous acquisition waits for the acquired iterator return; buffered failure returns unfinished custom cursors without hiding the primary error.

### Documentation

- Bundle a script-free ordered inventory report recipe using native Web Streams, complete escaped rows and an application-owned finite cursor.
- Document backpressure, cooperative producer cancellation, and the distinction between errors before and after HTTP headers commit.
- Compare the same report with buffered rendering and the actual jsx-async-runtime async-iterable path. No new renderer/API, types, runtime dependencies or exports.

## [0.1.0-alpha.10] - 2026-12-23

### Documentation

- Bundle a typed shared-cart example with a native form and optional first-open enhancement. It compares shared JSX, DOM updates and server-rendered fragments without requiring lume-js. Coalesced disclosure close/reopen transitions clear obsolete preview data before rendering; pagehide prevents queued lifecycle work from restarting.
- Include a separate reproducible comparison against jsx-async-runtime and HTMX. Document cache, trust, focus, request and lifecycle limits.
- No runtime, public exports, type declarations or dependencies changed.

## [0.1.0-alpha.9] - 2026-12-23

### Added

- Support automatic JSX that imports `createElement` from the package root for a key after a spread. Large mapped lists now pass through as arrays without exceeding function argument limits.
- Accept one JSX child for components typed with the standard `Child[]` contract. Components still receive an array. Required props and narrower child tuples remain checked.

### Changed

- Classic JSX and direct `h` calls now render an own `children` prop when positional children are absent. Remove that prop if the element should stay empty. Positional children win when both are supplied.

### Documentation

- Handle render failures and disconnects in the [Node streaming example](docs/api-reference.md#node-http-streaming). Clarify that iframe `srcdoc` needs trusted HTML.
- See the [standalone review and verification](https://github.com/sathvikc/lume-ssr/blob/main/docs/design/EVOLUTION.md#alpha9-decision).

## [0.1.0-alpha.8] - 2026-12-23

### Fixed

- Match HTML handler prefixes and boolean ARIA/enumerated attribute names ASCII case-insensitively without changing ordinary SVG attribute casing. Drop non-string handler values instead of serializing function source.
- Preserve the first parsed line break for ordinary HTML textarea, pre and listing children (including asynchronous children). Trusted inner HTML stays verbatim.

### Documentation

- Clarify script/style raw-text parsing and fix static CSS in older demos using explicit, fixed trusted code. HTML escaping is unchanged.
- Verify packed Node/Bun/Deno consumers and actual Chromium/Firefox HTML parsing; see the [independent review and alpha8 handoff](https://github.com/sathvikc/lume-ssr/blob/main/docs/design/EVOLUTION.md#independent-review-and-alpha8-handoff).

## [0.1.0-alpha.7] - 2026-12-23

### Changed

- Scope classic JSX declarations to the named `h` factory; importing the plain renderer no longer introduces global JSX declarations. This fixes a strict TypeScript conflict with React 18 types. Automatic runtime entry points keep their scoped JSX declarations.
- Code that relied on lume-ssr's ambient `JSX.Element` should import `Element` explicitly from `lume-ssr`. See [JSX setup and migration](docs/api-reference.md#using-more-than-one-jsx-provider). No runtime, export, or dependency changes.

### Documentation

- Verify strict TypeScript coexistence with pinned React 18/19, Preact and Hono providers in separate packed consumers under NodeNext and Bundler. See the [independent review and alpha7 handoff](https://github.com/sathvikc/lume-ssr/blob/main/docs/design/EVOLUTION.md#independent-review-and-alpha7-handoff).

## [0.1.0-alpha.6] - 2026-12-23

### Added

- Supply type declarations for the three existing compatibility subpaths; verify all six entries with NodeNext and Bundler resolution, production and development automatic JSX, and classic JSX in a clean packed consumer.

### Fixed

- Observe discarded native child promise rejections on void, raw and synchronous failure paths without starting lazy thenables or replacing the original error. Preserve case-sensitive CSS custom property names while retaining HTML encoding. No new public APIs or runtime dependencies.

### Documentation

- Bundle exact-version user guides, security policy, changelog and two working ESM examples. Online README links follow the evolution branch rather than historical main; offline documentation matches the installed version.
- Verify strict core suites, package consumers, native HTTP portability and real Chromium/Firefox flows; see the [independent review and alpha.6 handoff](https://github.com/sathvikc/lume-ssr/blob/main/docs/design/EVOLUTION.md#independent-review-and-alpha6-handoff).

## [0.1.0-alpha.5] - 2026-12-23

### Documentation

- Add a complete [standalone inventory consumer](examples/inventory/README.md) demonstrating native search, server-validated forms, accessible field errors, escaped data and POST/303/GET without client JavaScript or a framework.
- Verify the actual offline-packed app on Node, Bun and Deno, and the native browser flow in Chromium and Firefox with JavaScript disabled and enabled.
- Verify Node's HTTP adapter boundary with HEAD, TRACE and CONNECT; decline forbidden Fetch methods without an internal server error.
- No renderer behavior, public API or dependency changes. The example is a local synthetic demo, not a production inventory system. See [review and readiness evidence](https://github.com/sathvikc/lume-ssr/blob/main/docs/design/EVOLUTION.md#independent-review-and-alpha5-handoff).

## [0.1.0-alpha.4] - 2026-12-23

### Documentation

- Verify the standalone packed package on Bun 1.5.0 and Deno 2.9.10, including all six exports, automatic native TSX, direct Fetch and Streams, and concurrent native HTTP rendering with controlled cancellation.
- Add a reproducible offline packed-consumer check and native server integration guide. No runtime behavior or dependency changes.
- Document Deno's legacy request-abort behavior and measured disconnect-only option; do not claim verification on managed edge hosts. See [runtime portability](docs/portability.md) and the [independent review](https://github.com/sathvikc/lume-ssr/blob/main/docs/design/EVOLUTION.md#independent-review-and-alpha4-handoff).

## [0.1.0-alpha.3] - 2026-12-23

### Added

- Add `progressive: false` to `renderToStream` and `htmlResponse` for fully resolved HTML without generated swap scripts.
- Add a per-response `nonce` for generated scripts in progressive rendering. The server still generates CSP nonces and sets its own policy headers.

### Changed

- Scope swaps to their preceding chunk and a unique live div marker. Reject duplicate emitted boundaries instead of silently reusing their markers.
- Out-of-order progressive swaps apply to ordinary live DOM locations where the temporary div is valid. Buffer direct table, row, select, SVG and inert authored template contents. A CSP nonce does not override disabled scripts or make these contexts valid.
- Output demand and cancellation control registered progressive recoveries. An unregistered buffered `onError`, including a nested buffered subtree, follows the eager application promise. It can run before a read or after cancelling or aborting the body. Pass a signal to cancellable application work as appropriate; this is a clarification of prior behavior.
- Reserved marker collisions and reusing a rendered boundary remain unsupported. See [stream policy](docs/api-reference.md#stream-policy) and [independent review](https://github.com/sathvikc/lume-ssr/blob/main/docs/design/EVOLUTION.md#independent-review-and-alpha3-handoff).

### Documentation

- Verify a mixed progressive shell plus buffered restricted subtree, correct and wrong nonces in concurrent requests, and script-free inventory under disabled JavaScript and strict CSP in Chromium and Firefox.

## [0.1.0-alpha.2] - 2026-12-23

### Changed

- Encode one chunk per pull. Cancel a reader or unlocked Response body to abandon pending output and suppress later registered progressive boundary recovery and logging. Add optional `renderToStream(Page, props, { signal })` and `htmlResponse(Page, { props, signal })`. Abort errors reads with its reason.
- Drain or cancel each body. Registered progressive recovery and logging now wait for reader demand. Previously a nested template could arrive before its marker. Consumers must allow the parent to finish independently of that child chunk.
- Eager work can continue after cancellation. Give cancellable operations their own signal. Progressive swaps still require inline scripts and a valid location for a div. See [stream lifecycle](docs/api-reference.md#stream-lifecycle) and [decisions and checks](https://github.com/sathvikc/lume-ssr/blob/main/docs/design/EVOLUTION.md).

### Fixed

- Isolate nested buffered functions, streams and reentrant reads. Release signal listeners and pending output on completion, failure or cancellation.
- Send nested swaps after their markers, skipping unreachable results and retiring replaced fallback descendants. Siblings still stream independently.

## [0.1.0-alpha.1] - 2026-12-23

First standalone prerelease checkpoint from main at f21c1e9. The historical npm release remains separate. See [verification and rationale](https://github.com/sathvikc/lume-ssr/blob/main/docs/design/EVOLUTION.md).

### Added

- Resolve nested asynchronous children in order across JSX, fragments, plugin replacements and Fetch responses. Await list callbacks and trusted document slots while preserving immediate synchronous results.

### Changed

- Distinguish SafeString from arbitrary objects in TypeScript, type promise-like children and infer function component results. Add standalone ESM and strict TSX package checks.
- Suspense error callbacks now follow child escaping. Return an element for markup. Plain strings will display as text.
- Plugin tag replacements must be primitive strings. A value with only a toString method no longer qualifies as a SafeString in TypeScript.
- Root strings, list callback strings and document slots remain trusted HTML, including after awaiting. Keep dynamic text inside elements or fragments. Await lists or documents when any part can be asynchronous.
- Progressive Suspense still needs inline scripts and a valid place for a temporary div. See the [API limitations](docs/api-reference.md#suspense).

### Fixed

- HTML-encode style object keys and coerced state IDs. Report a missing top-level JSON representation with a TypeError.
- Observe early boundary failures and skipped promise rejections. Preserve child chunks that arrive before their parent markers.
