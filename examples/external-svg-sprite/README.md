# Native SVG sprites shared between pages

Use a small same-origin SVG file for stable artwork that appears across several pages. The server renders ordinary inline SVG references; the browser loads and renders the asset without client JavaScript, an icon library or Lume.js.

```tsx
<svg width={24} height={24} viewBox="0 0 16 16"
  preserveAspectRatio="xMidYMid meet" aria-hidden="true">
  <use href="/icons-v1.svg#ready" width={16} height={16} />
</svg>
<span>Ready</span>
```

Serve the authored SVG file with `image/svg+xml`, and use an immutable cache policy only for a versioned URL whose content will not change. The sample's three simple symbols are authored local shapes, not external artwork. Its alternative keeps one shared set of inline symbols in each document (not duplicated paths per icon). Both use an explicit allowlist of symbol IDs.

A decorative icon next to a visible label is hidden from the accessibility tree. For informative artwork, put the accessible name on the actual outer SVG, not only inside a referenced symbol. The migration example labels its outer SVG with a title. Native text remains useful even if the asset does not load.

## Legacy references and CSP

Use the native `href` attribute for new SVG. Legacy `xlink:href` is deprecated; if migrating older markup use the literal namespaced spelling and explicit XLink declaration. This renderer preserves markup names rather than mapping React-style xlinkHref. When both attributes are present, href takes precedence. The HTML parser supplies the namespace and adjusts SVG attribute case; no client DOM work is required.

An actual same-origin external sprite needs a policy permitting the resource. This fixture uses `default-src 'none'; script-src 'none'; img-src 'self'; base-uri 'none'` on the HTML. The blocked control changes img-src to none and leaves the native text/link usable. Do not weaken a site's CSP merely to load decorative art. Same-origin tests here do not establish cross-origin use behavior. Keep SVG, reference URLs, IDs, CSS and interpreted values application-controlled; escaped attributes do not sanitize SVG or authorize URLs. The inline alternative's raw() wraps only fixed authored symbols, never request data.

Primary references: [SVG 2 use](https://www.w3.org/TR/SVG2/struct.html#UseElement), [SVG 2 deprecated XLink references and precedence](https://www.w3.org/TR/SVG2/linking.html#XLinkRefAttrs), [HTML foreign attribute adjustment](https://html.spec.whatwg.org/multipage/parsing.html#adjust-foreign-attributes), [CSP img-src](https://www.w3.org/TR/CSP3/#directive-img-src). Existing [inline chart and MathML example](../foreign-content/README.md) covers integration points, unique IDs, and progressive placement.

## Run

From an exact checkout, copy the typed view and server into an isolated consumer:

```sh
checkout="$PWD"
demo="$(mktemp -d)"
tarball="$demo/$(npm pack --ignore-scripts --pack-destination "$demo" --silent)"
cd "$demo"
npm init -y
npm pkg set type=module
npm install "$tarball"
cp "$checkout"/examples/external-svg-sprite/{view.tsx,server.mjs} .
npx --yes --package typescript@5.9.3 tsc --strict --target ES2022 \
  --module NodeNext --moduleResolution NodeNext --jsx react-jsx \
  --jsxImportSource lume-ssr view.tsx
node server.mjs
```

Open the printed loopback URL. Follow Next report for a second page using the same asset. The /sync/inline/one alternative has one inline set of symbols, /sync/migration shows the modern/legacy controls, and /sync/blocked/one deliberately prevents the asset. The native HTML reference, resolved and ordered modes use the same authored resource and semantics. There are no external calls or user data. The page is one small finite fragment; ordered streaming is included to verify existing behavior, not as a performance recommendation.

## Real browser evidence

Actual installed0.9.3; Node18.20.8 and24.24.0, sandboxed official Chrome156.0.8078.4 / Playwright1.64.1. [Node18](evidence-node18.json) and [Node24](evidence-node24.json) receipts identical apart from server host. Sixteen contexts per host (native, sync, resolved, ordered × inline, external, migration, blocked), page JavaScript disabled.

- Native and Lume outputs match exactly after only replacing mode-specific route URLs. Seven visible icons per report have the expected SVG namespaces, viewBox/aspect attributes and native use bounding boxes. Actual element screenshot RGB center pixels match the three authored colors in each strategy. The accessible link name is Next report, and keyboard Tab/Enter navigates to the second page.
- Each cold external page fetches the sprite once from the server; the next actual page navigation in the same fresh browser context makes zero further sprite GETs in the tested browser. Inline makes zero on both pages. This observes the local server requests, not a universal cache guarantee.
- Modern href and legacy namespaced xlink:href both render; the HTML parser supplies the XLink and xmlns declarations' namespaces. Conflicting references render the modern target (geometry and pixel), and the camelCase negative has no rendered geometry. The informative SVG's outer title gives the expected browser accessible name, including escaped literal markup-looking text.
- CSP img-src none results in no sprite GET, zero use geometry and white sampled pixels, while visible labels and the named native link remain. No scripts, external requests or injected nodes. Disallowed arbitrary reference names are rejected by the sample's allowlist. The sprite's bodyless HEAD and media/cache headers are also checked.

The stronger shared-inline baseline matters. For the actual synchronous pages:

| Bodies only | Cold raw / gzip / Brotli | Two-page raw / gzip / Brotli |
| --- | ---: | ---: |
| Shared inline | 1,935 / 509 / 373 B | 3,870 / 1,019 / 746 B |
| External sprite | 2,010 / 604 / 452 B | 3,664 / 992 / 721 B |

The asset is356/216/183B. These sums use exact actual identity body sizes and offline compression of each separate body, with the observed one asset GET for the journey; headers, cache metadata and network delay excluded. The external approach loses on cold load and modestly saves body bytes over two pages in this fixture. No speed claim, general savings threshold, cache guarantee, physical-device or assistive-technology certification. Use the inline alternative for small standalone pages.

Replay by installing Playwright-core1.64.1 and pngjs7.0.0 separately, using the [verified official Chrome setup](https://github.com/sathvikc/lume-docs/tree/4f3298e9fe507486d8da382b5fa39c81ab1e68fb/examples/external-docs/rtl-versions) (archive SHA-256 c3e50596aef52c58f8fda3c6b3411c33d34c88b177b3ed1c2243359fd3b8ba20), and copying worker.mjs/verify.mjs to the compiled consumer:

```sh
node verify.mjs /absolute/tools/node_modules/playwright-core/index.mjs \
  /absolute/tools/node_modules/pngjs/lib/png.js \
  /absolute/chrome-headless-shell /absolute/path/to/node18
node verify.mjs /absolute/tools/node_modules/playwright-core/index.mjs \
  /absolute/tools/node_modules/pngjs/lib/png.js \
  /absolute/chrome-headless-shell "$(command -v node)"
```

No renderer change is needed; example/tools remain source-only.

Strict217 core tests pass on both hosts; full packed TypeScript5.4.5/5.9.3 and the actual view's [24 typed combinations](typed-evidence.json) pass across classic/automatic/development JSX, NodeNext/Bundler, both compilers and hosts. Prior HTTP/2 receipt exact, paused50k ordered report retains5,037,842 bytes/50,002 chunks and SHA-256 d7bf048d4a5c347d7d8e8358a0b58b5f5a033efee8111e0b98972c21a851124e, one release. Both pinned Docs0.44.0 mounts pass17 HTML/775 local links/assets/357 fragments/34 GET+HEAD/404. Fresh standalone0.9.3 archive78,670B SHA-256 b3e374d57a6d5ab6f003e8c80cbc46f2395265bf38976cdd8e8f6f7fa7db7cf4 remains byte-identical.
