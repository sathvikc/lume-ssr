# Lume-SSR architecture

See the [design notes](design/README.md) for scope, decisions and version evidence.

## Problem it solves

Render JavaScript or JSX to HTML on the server or at build time with no runtime or peer dependencies. Ordinary and buffered output require no browser JavaScript. Optional out-of-order Suspense swaps use inline scripts.

## System diagram

```
     .jsx source ── classic pragma (h) ──────────────┐
                 └─ automatic runtime (jsx/jsxs) ────┤   "jsxImportSource": "lume-ssr"
                                                     ▼
        ┌─────────────────────────────────────────────────────────┐
        │ src/core/jsx.js  h(type, props, ...children)            │
        │   • flatten inputs for components and plugins only      │
        │   • element plugins hook (skip hooks when none are registered)
        │   • tag-name validation  • dangerouslySetInnerHTML      │
        │   • renderChildren: sync fast path, switches to         │
        │     Promise.all mid-list when it meets an async child   │
        └────────────┬────────────────────────────────────────────┘
                     ▼ tags: SafeString | Promise<SafeString>
                       components: their own markup or promise-like result
   ┌──────────────────────────────┐   ┌────────────────────────────────────┐
   │ src/core/render.js           │   │ src/core/stream.js                 │
   │  renderToString (fn/element/ │   │  Suspense: registers boundary,     │
   │   array/promise →            │   │   streams fallback now             │
   │   string|Promise<string>)    │   │  renderToStream: shell first, then │
   │  renderDocument (lang        │   │   <template>+swap per boundary as  │
   │   escaped; head/body/scripts │   │   each promise resolves            │
   │   are trusted-HTML params)   │   │   (web ReadableStream<Uint8Array>) │
   │  serializeState (hydration   │   │  htmlResponse: new Response(stream)│
   │   JSON, </script>-safe)      │   └────────────────────────────────────┘
   │  renderArray (sync or async)   │
   └──────────────────────────────┘
        plugins (src/core/plugins.js): use({name, element(tag,props,children)})
        a11y (src/core/a11y.js): opt-in warnings, implemented as a plugin
```

The separate src/core/sequence.js helper renders a synchronous or asynchronous iterator in order using the same child renderer and a demand-controlled Web Stream. Its optional opening, row and closing callbacks run on demand, without using Suspense registration. sequenceResponse adds a native Response with shared metadata validation in src/core/response.js; the existing renderToStream path is unchanged.

## Module walkthrough

### `src/core/utils.js`
- **`SafeString`** — the trust boundary; **`raw(str)`** is the explicit opt-in.
- **`escapeHtml`** — regex fast path for text needing no escaping, with separate paths for dense and long, sparse escapes; SafeStrings pass through; non-strings return unchanged (all render call sites now `String()` first).
- **`formatAttributes`** — attribute-**name** validation (`/^[a-zA-Z:@][a-zA-Z0-9:._@-]*$/`, bounded 1000-entry cache; rejects invalid names while allowing Alpine/Vue shorthands); string fast-path; `className/htmlFor` mapping; ARIA + enumerated attrs (`draggable`, `spellcheck`, `contenteditable`, `writingsuggestions`) render literal `"true"/"false"`, boolean `translate` renders `yes`/`no` and boolean `autocorrect` renders `on`/`off`; other booleans use presence shorthand (never for `on*`); style objects via `formatStyle` (keys and values escaped); `on*` string values render escaped, functions are dropped.

### `src/core/jsx.js`
- `h()` uses an own children prop when positional children are absent. It flattens array children for components and plugins. Ordinary elements traverse arrays directly. It invokes function components with filtered children and returns their own result. For string tags, it runs element plugins, validates the tag name (throws on invalid), handles `dangerouslySetInnerHTML`, void tags, and builds `SafeString` (or `Promise<SafeString>` when children are async).
- `renderChildren()` renders synchronously until it meets a Promise, then switches to `Promise.all` for the remainder — synchronous trees do not need promises.
- `formatChild()` escapes strings and `String(object)`s, passes SafeStrings, renders numbers, drops null/undefined/booleans (enables `{cond && <X/>}`).

### `src/jsx-runtime.js` / `src/jsx-dev-runtime.js`
Automatic transforms (`jsx`/`jsxs`/`jsxDEV`/`Fragment`) delegate to `h`. For an explicit key after a spread, compilers can instead import `createElement` from the root module. It drops the key and calls `h`.

### `src/core/render.js`
- `renderToString` — recursive over functions/elements/arrays/promises/SafeStrings; strings are trusted markup. Return type is `string | Promise<string>`.
- `renderDocument` — HTML5 shell; `lang` escaped; `head/body/scripts` are trusted-HTML parameters by design.
- `serializeState(state, {id})` — embeds JSON for a browser client: `<script type="application/json">` with `<`, U+2028, U+2029 escaped in the payload and the id attribute escaped; read it with JSON.parse and textContent, with or without Lume.js.
- `renderArray` joins trusted callback markup in order. It and `renderDocument` return strings when fully synchronous and promises otherwise.
- `async.js` joins remaining siblings concurrently. A resolved child is formatted again so a newly exposed array can contain more async children.

### `src/core/stream.js`
- **`Suspense`** — during a `renderToStream` pass, async children register a boundary and a synchronous fallback renders in place (`<div data-lume-boundary=N style="display:contents">`). The explicit buffered policy disables registration; the subtree resolves as ordinary HTML. Outside progressive rendering it's a transparent async pass-through. `onError(err)` may recover with markup; otherwise progressive rendering leaves the fallback and logs, while buffered rendering rejects. Only registered progressive recovery waits for output demand; buffered recovery is application work.
- **`renderToStream`** — evaluates the component function while a module-level boundary registry is active (JSX evaluation is fully synchronous, so concurrent renders can't interleave), flushes the shell + an inline swap script, then streams each boundary as `<template data-lume-chunk=N>` + `$lume(N)` swap call as its promise resolves — out-of-order streaming with no client runtime beyond that script.
- **`htmlResponse`** — `new Response(renderToStream(...))` with `text/html` for Fetch-compatible handlers. Verified on Node, Deno and Bun; managed edge runtimes are untested. See [runtime portability](portability.md).

### `src/core/plugins.js` + `src/core/a11y.js`
`use({name, element(tag, props, children)})` hooks run per HTML element before validation/formatting and may replace tag/props/children (image defaults, URL rewriting, etc. — see docs/extending.md). Process-global by design. The opt-in a11y checker (`enableA11yWarnings()`) is itself a plugin: img-alt, iframe-title, html-lang, href-less anchors, positive tabindex, click-handlers-on-div warnings at render time.

## Testing & CI

Core tests in `test/` use Node's built-in test runner. They cover JSX, attributes, string and document rendering, streaming, plugins, accessibility warnings and the JSX runtimes. See [AGENTS.md](../AGENTS.md) for the current CI matrix, coverage gate and release checks.

## Dependency rationale

The runtime has no dependencies. Build, example, test and verification tools are development dependencies only.

## Extension points

1. **Element plugins** (`use`) — inspect or change rendered elements.
2. **`raw()` / SafeString** — participate in the trust model.
3. **`serializeState`** — embed JSON for a browser client.
4. **`htmlResponse` / `renderToStream`** — connect to a server that accepts Fetch responses or web streams.
