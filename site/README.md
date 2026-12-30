# Lume SSR documentation website

This is the actual website source for Lume SSR. It uses Lume Docs as a separate build tool and does not change the renderer's package or runtime. The site can be built and previewed locally without deploying it.

## Build locally

Use Git, npm and Node.js 20 or later (the library itself supports Node 18). From the Lume SSR repository root, obtain the generator at its pinned 0.45.0 commit:

```sh
tools="$(mktemp -d)"
git clone https://github.com/sathvikc/lume-docs.git "$tools/generator"
git -C "$tools/generator" checkout --detach e1066373208818f3786265b143df3b694819dfff
npm ci --prefix "$tools/generator" --ignore-scripts --no-audit --no-fund
generator="$tools/generator/src/cli.js"

node site/prepare.mjs
cd site
node "$generator" check
node "$generator" build
node "$generator" preview
```

Open http://127.0.0.1:4173/. Changes to the public guides or site pages need another `node prepare.mjs` and build from the site directory (stop the old preview first). The generator's source and dependency lock are pinned to this commit. No registry release of Lume Docs is required. The generator renders pages with its own vendored copy of Lume SSR's `render.js`, `utils.js`, `async.js` and `registration.js` (recorded from 0.11.2 and byte-identical to those files in 0.13.2); the site's existing opt-in body search loads its pinned Lume.js 2.8.0 subset. Ordinary reading pages remain script-free. This does not add any dependency to the renderer being documented.

To use the packed CLI instead, pack the same generator checkout and install it in a separate temporary consumer:

```sh
npm pack "$tools/generator" --ignore-scripts --pack-destination "$tools"
npm install --prefix "$tools/installed" --ignore-scripts --no-audit --no-fund --save-exact "$tools/lume-docs-0.45.0.tgz"
generator="$tools/installed/node_modules/.bin/lume-docs"
node "$generator" --version
```

The exact generator tarball SHA-256 is `e04cf8262dc33a93638888b0f2207cfd62c96190b541b01899c0d065cadeb352`. The packed package is pinned; npm resolves its dependency graph in that consumer. Use the source checkout instructions above for the generator's exact locked graph.

## Preview a GitHub Pages-style subpath

From the site directory, after preparing inputs:

```sh
LUME_DOCS_BASE=/lume-ssr/ node "$generator" check
LUME_DOCS_BASE=/lume-ssr/ node "$generator" build
LUME_DOCS_BASE=/lume-ssr/ node "$generator" preview
```

Open http://127.0.0.1:4173/lume-ssr/. The contents of `dist-docs/` are the static site. The same base must be used when building and previewing. Only for a real chosen host, set `LUME_DOCS_SITE_URL` to the full public URL ending in the base path to enable canonical URLs and a sitemap. Building here does not publish anything.

## Edit the pages

- Write the landing, quick start, examples, safety and FAQ in `content/`.
- Edit the authoritative API, integrations, optional browser behavior, portability guides and changelog in the repository itself. `prepare.mjs` copies only those files into ignored `generated-content/`.
- Navigation, search, the theme and external-source mappings live in `lume.config.mjs`. External example, security and design links point to the exact SSR reference commit in that config. Update that pin when the linked material changes. Page-source links follow the working branch.
- Inspect the Markdown and code examples, then run the CLI checks and the preview at both URL bases. Run `node "$generator" check --all-links` for the full link diagnostic pass. For an optional Python 3 audit, run `python3 verify.py / "$generator"` after a root build and `python3 verify.py /lume-ssr/ "$generator"` after a subpath build (with an executable CLI from the packed installation). It starts and stops its own loopback preview. Do not commit the generated input, output, tools or dependencies. No workflow is configured to deploy this site automatically.

See the [0.44.4 adoption proof](ADOPTION-0444.md) for the improved narrow-screen table focus, exact output comparison and static, request-time and watched preview checks. The [0.44.0](ADOPTION-044.md) and [0.39.2](ADOPTION.md) proofs remain historical evidence.

The example gallery's [actual capture manifest](../examples/screenshots/native-manifest.json) and [site evidence](gallery-evidence.json) record the three native preview images and JS-off root/subpath browser checks. After building either base, run `node verify-gallery.mjs "$generator" / /absolute/path/playwright-core/index.mjs /absolute/path/chrome-headless-shell` (use `/lume-ssr/` for that build) for the optional keyboard/image audit. It reads the actual CLI preview.


The site describes the standalone version in the checkout. When documenting a new version, update the quick start, announcement, landing and FAQ together. Existing runtime test evidence remains version-specific.
