# CLAUDE.md — Lume-SSR

Start with [AGENTS.md](AGENTS.md) and [the standalone decision log](docs/design/EVOLUTION.md).
The historical branch notes have been superseded. Work only on
`evolution/standalone-ssr`. Use pre-1.0 prereleases for reviewed milestones.
Tagging and publication remain with the maintainer.

## Directory map

```
src/index.js            # exports: h, Fragment, renderToString, renderArray, renderDocument,
                        #   serializeState, escapeHtml, raw, SafeString, formatAttributes,
                        #   formatStyle, renderToStream, Suspense, htmlResponse, use, unuse,
                        #   enableA11yWarnings, disableA11yWarnings
src/jsx-runtime.js      # automatic transform: jsx/jsxs/Fragment ("jsxImportSource": "lume-ssr")
src/jsx-dev-runtime.js  # dev variant (delegates to jsx-runtime)
src/core/jsx.js         # h() pragma: lazy flatten, plugin hook, tag validation, renderChildren
src/core/utils.js       # SafeString, raw(), single-pass escapeHtml, formatAttributes
                        #   (name validation + cache, ARIA/enumerated booleans), formatStyle
src/core/render.js      # renderToString (arrays + async, honest union type), renderArray (sync or async),
                        #   renderDocument (lang escaped), serializeState (hydration handshake)
src/core/stream.js      # renderToStream (web ReadableStream), Suspense (out-of-order swap),
                        #   htmlResponse (one-line web-standard Response)
src/core/plugins.js     # use()/unuse(): element(tag, props, children) hooks, process-global
src/core/a11y.js        # opt-in render-time a11y warnings (implemented as a plugin)
types/                  # handwritten .d.ts × 3 — update with any public API change
test/                   # node:test suites: jsx, attributes, render, stream, plugins, a11y, jsx-runtime
docs/ai/, docs/design/  # agent laws · philosophy/decisions/vision (owner's record)
docs/extending.md       # plugin-system guide
examples/, scripts/     # runnable demos, example dev-server/static-build (tsx-run)
.github/workflows/ci.yml# Node 18/20/22 matrix, node --test
```

## Commands

```bash
npm test                 # node --test
npm run dev:examples     # express dev server over examples/
npm run build:examples   # static-build examples into dist/
```

## The 5 Immutable Laws (docs/ai/AGENT_CONTEXT.md — never break)

1. NO client runtime — output is pure HTML strings (the Suspense swap script is the one deliberate, ~200-byte exception; keep it that way).
2. NO Node.js specifics in `src/core/` — universal only (web `ReadableStream`, not Node streams).
3. NO virtual DOM. 4. NO proprietary syntax — standard JSX. 5. Pure function components.

## Gotchas & invariants

- **SafeString is the trust boundary**; `raw()` is the only sanctioned way to mark trusted HTML. Plain strings passed to `renderToString`/`renderDocument` bypass escaping — caller-owned trust, keep documented.
- **Async return types:** `renderToString` returns `string | Promise<string>` (honest and
  typed). Use await for async lists and document slots too.
- **`renderToStream` needs a component FUNCTION** (`renderToStream(() => <Page/>)`) so Suspense boundaries register with that render; passing an evaluated element skips boundary registration. Suspense fallbacks must be synchronous (throws otherwise).
- **Plugins are process-global** — register at server start, not per request. `h()`'s
  fast path is `registeredPlugins.length === 0`.
- **Attribute names** must match `/^[a-zA-Z:@][a-zA-Z0-9:._@-]*$/` (Alpine/Vue shorthands like `@click`, `x-on:click.prevent` intentionally allowed); invalid names are silently dropped. Tag names must match `/^[a-zA-Z][a-zA-Z0-9-]*$/` or `h()` throws.
- **ARIA + enumerated attrs** (`draggable`, `spellcheck`, `contenteditable`) render literal `"true"/"false"`; other booleans use presence shorthand; boolean `on*` never renders.
- **Void tags silently drop children.** `on*` string props render as inline handlers
  (avoid under strict CSP). Generated inline Suspense scripts bypass plugins.
  Use fully resolved rendering for pages that disallow them.
