# AGENTS.md: how to work on Lume SSR

Instructions for everyone changing this repository. This is the only copy. `CLAUDE.md` imports it; edit this file.

## What this is

Lume SSR renders ordinary HTML from JavaScript or typed JSX. It is a rendering primitive, not a framework. No routing, data layer, virtual DOM, required browser runtime or runtime dependencies. Lume.js is optional and independent.

Before designing a change, read:

1. `docs/ARCHITECTURE.md`: modules and behavior.
2. `SECURITY.md`: trust boundaries; never weaken them.
3. `docs/design/EVOLUTION.md`: the decision and verification log through 0.13.1; later version records are in `evidence/releases/`.
4. `docs/design/README.md`: which design notes are current and which are historical.

`docs/design/VISION.md`, `CORE_PHILOSOPHY.md`, `DESIGN_DECISIONS.md` and the other notes marked historical record early proposals. Read them for background only; current verified behavior and the newer decisions take precedence.

## Commands

```sh
npm test                  # core tests, no dependencies needed
npm ci                    # development tools; use Node 24 here
npm run validate          # full coverage, JSX examples, installed package and types
npm run dev:examples      # example server
node examples/standalone.mjs
node scripts/check-package.mjs /path/to/tsc
```

CI runs core tests on Node 18/20/22/24. Node 24 runs the four coverage gates and verifies the packed package. See [site/README.md](site/README.md) for root and subpath site checks; see [portability](docs/portability.md) for native runtime checks. Run `node bench/index.js` from the checkout after installing the benchmark workspace dependencies if you touch the hot path.

## Hard constraints

- Zero runtime dependencies; `src/core/` uses web APIs, not Node built-ins or DOM APIs.
- No escaping or tag/attribute-name validation bypass. Root strings are trusted HTML; text children escape by default. Explicit `raw()` and `dangerouslySetInnerHTML` accept trusted HTML only. Attribute escaping does not validate URLs or executable values.
- Components are plain functions that return HTML values or promises; no classes, lifecycle hooks, proprietary syntax or required client runtime.
- New capabilities should be separate helpers or plugins when possible. Plugins are trusted, process-global code. Register once, not per request.
- Keep the no-plugin fast path cheap; compare actual benchmark results when changing `jsx.js` or `utils.js`.
- For each bug, add a test that fails before the fix, then cover the nearest valid, invalid and boundary cases. If a case cannot be automated, record what you tried. Every behavior change needs tests; update handwritten type declarations with signature changes. Test a packed consumer when changing public behavior.

## Don't touch without being asked

- Pushing to `main`, other people's branches, PRs, publication or deployment. Work on a topic branch from `main` and propose changes through a pull request against `main`. Version tags are separate reviewed milestones, never release triggers; follow [.github/RELEASE_CHECKLIST.md](.github/RELEASE_CHECKLIST.md).
- Version numbers except for a reviewed 0.x milestone agreed with the maintainer; no 1.0.0. Repository-only research and tooling do not require a new version. Updated guides shipped inside the package can justify a patch.
- Generated examples or site output, lockfiles without a dependency change, or historical decision entries. Append the reason for a new decision; do not rewrite history.

## Directory map

```
src/core/jsx.js       h(), Fragment, children and components
src/core/render.js    renderToString, renderDocument, serializeState
src/core/stream.js    renderToStream, Suspense, htmlResponse
src/core/sequence.js  ordered iterator fragments and cleanup
src/core/utils.js     escaping, attributes, raw, SafeString
src/core/plugins.js   use/unuse; a11y.js is an opt-in plugin
src/core/async.js     promise observation and async array cycle checks
src/core/response.js  Fetch Response validation shared by both helpers
src/core/registration.js  synchronous Suspense registration window
src/jsx*-runtime.js   automatic JSX exports
types/                handwritten declarations
test/                 node:test
bench/                comparisons, own dependencies
examples/             runnable local applications
docs/                 API, guides and design decisions
site/                 Lume Docs inputs and configuration
```

## Behavior that is easy to get wrong

- Sync rendering returns a string; async rendering returns a promise. Do not force all renders to be async.
- A progressive stream must receive an unevaluated component function. Suspense registers before the first await; fallbacks must be synchronous. Use resolved mode when scripts or markers are unsuitable.
- Ordered renderSequence yields use child escaping, acquire only on demand, and require a cooperative iterator for timely cleanup. Do not conflate this with progressive Suspense.
- `escapeHtml` returns non-strings unchanged; stringify first. Void elements discard children. Inline event attributes require application-controlled strings; non-strings are dropped.
- ARIA and enumerated booleans render explicit values. Attribute names allow `@` and `:`; any expansion must prove it cannot terminate an attribute or tag.
- Generated Suspense swap scripts bypass plugins. Use a fresh request nonce when enabling swaps under nonce-based CSP.

## What each change needs

| Change | Required |
| --- | --- |
| Public API | Tests, types, reference, changelog, decision if new design |
| Behavior or security fix | Regression tests, relevant docs, changelog, types if needed |
| Runtime or build change | Relevant packed-consumer/portability checks |
| Docs or example | Run snippets, check links and site, keep historical evidence intact |
| Hot-path change | Compare benchmarks as well as tests |

## Writing

- Never hard-wrap new Markdown prose or commit bodies. One paragraph or list item is one line; break lines for headings, lists, tables and code.
- Say what the feature does first. Show a small working example and the output. Put setup next, then deeper reference, caveats and related links.
- Write for a developer who has not read the source. Use ordinary words and descriptive headings. Do not repeat promises across pages, add marketing copy, or invent performance/security claims.
- Keep guides focused on one task; API details belong in the reference, implementation and historical measurements in design or benchmark docs.
- Keep existing heading links stable. Screenshots must come from the actual runnable example, with descriptive alt text and reproducible steps. Label non-browser output accurately.
- Changelog: follow [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), as lume-js does. Add entries under `## [Unreleased]`; at release, rename it to `## [x.y.z] - YYYY-MM-DD`. Use only the sections that have entries, in this order: Added, Changed, Deprecated, Removed, Fixed, Security, Documentation. One user-facing sentence per entry, a clear bold lead, migration guidance for breaking changes. Put test counts and measurement methods in the verification record, not the changelog. Do not reword old entries.

## Code and commits

ES modules, `const` by default, four-space source indentation, JSDoc on exports. Comments explain constraints the code cannot show. Use Conventional Commits; keep each change reversible, with tests and documentation in the same commit. Explain why in the body. No AI model names or tool signatures.
