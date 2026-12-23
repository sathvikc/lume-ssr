# Contributing to Lume-SSR

Before contributing, read the project guidelines and run the tests.

## Scope

Keep the renderer focused on HTML. Put routing, Markdown pipelines and optional browser enhancements in application code, plugins or separate packages. See [plugins and server integrations](docs/extending.md).

## What we welcome

- Bug fixes **with a regression test**
- Security hardening (see `SECURITY.md` — red lines apply)
- Performance improvements that keep `node bench/index.js` honest
- Better error messages, types, and docs
- New element plugins as *examples/recipes* in docs
- Recipes for servers/runtimes we haven't documented

## Keep out of the core

- Options that disable escaping, global raw-HTML modes or validation bypasses. See [security](SECURITY.md).
- Runtime dependencies in `src/`
- Routers, data-fetching layers, caching layers, CSS-in-JS in core
- Node/DOM-specific APIs in `src/core/` (web standards only)
- VDOM, class components, lifecycle hooks, proprietary template syntax
- Unnecessary changes to existing exports. Prefer adding helpers or plugins.

## Workflow

```bash
npm install          # dev deps (tsx, esbuild...) — core itself has none
npm test             # node:test, must pass on Node 18+
npm run build:examples
cd bench && npm i && npm run bench   # if you touched the hot path
```

Before submitting:

1. Tests pass (`npm test`) and new behavior is covered by new tests.
2. If you changed a public signature, update `types/*.d.ts` and check with `npx tsc --noEmit --strict types/*.d.ts`.
3. For a security fix, add a test that reproduces the issue.
4. Keep commits focused; explain why in the message body.

## Code style

ES modules, functional components only, `const` by default, JSDoc on public
functions. Comments should state constraints the code can't express — not
narrate the code. Match the file you're editing.

## Conduct

Be kind, be honest, assume good faith. Criticism of code is welcome;
criticism of people is not.
