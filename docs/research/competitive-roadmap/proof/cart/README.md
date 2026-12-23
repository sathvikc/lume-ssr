# Proof: one cart template, server and browser

Can the Lume-SSR alpha.9 renderer implement the useful parts of islands architecture in an existing server without a new framework, mandatory Lume.js, hydration or a mandatory bundler?

This synthetic example is **selective enhancement**, not hydration. A server-rendered native details/summary cart disclosure remains useful without JavaScript. The exact same compiled typed JSX function renders both the initial empty cart and the new cart body after delayed JSON arrives. The browser imports the same module as the server and updates only a display region. The stable “Open full cart” link and enhancement-only refresh button remain outside that region. The example uses the installed package, not source imports or an altered runtime.

## Reproduce

Copy this directory to `./cart-proof` in a clean temporary parent directory. Run the commands below from that parent. The browser harness is stored verbatim as [test.mjs.example](test.mjs.example) so the repository's dependency-free `node --test` run skips it. Restore the filename **in the temporary consumer only**. The test overwrites that copy's result.json.

    git clone https://github.com/sathvikc/lume-ssr.git baseline
    git -C baseline checkout --detach ada362bd1fa54a833d03319b54811627f8b2d1e7
    (cd baseline && npm pack --ignore-scripts --pack-destination ../cart-proof)
    cd cart-proof
    cp test.mjs.example test.mjs
    npm ci --ignore-scripts --no-audit --no-fund
    npx playwright install chromium firefox
    npm test

Use Node 24 for this exact test harness; the library itself supports Node 18+. No generated tarball or node_modules belongs in the research branch. The checked-in result.json is from an actual post-recovery run. The previously observed tarball SHA256 was 937d692a3dc38c248bb3fc3407fad04812d49950b9faf6a41237f051cc5932fd. Both proof lockfiles check the packed bytes. Use npm 11.21.3 to match the recovered environment. If another packer produces different bytes, verify the installed files against the pinned blobs and record a new local lock and pack hash separately. All 18 installed source, declarations and manifest matched pinned GitHub blobs (source-blob-verification.json). The previously compiled shared module SHA256 was a5b49957a5d205ea1217a8432e21cb417bfcbe2a13d80a76b9f276218b412b0c; the test compares the local compiled module and actual same-origin browser-served bytes.

Select browsers with CART_BROWSERS=chromium or CART_BROWSERS=firefox. CART_CHROMIUM_PATH can select an available Chromium executable. CART_TOOLING_DIR may point to a separate directory with the pinned Playwright package installed. Start node server.mjs after building to print a loopback-only URL: /demo serves native ESM, /bundled is the optional optimized variant, /static ships no scripts at all, and /cart serves the complete cart. Node v24.24.0, TypeScript 5.9.3, esbuild 0.28.2 and Playwright 1.66.1 were used in the original runs.

The essential transform is only npx tsc -p tsconfig.json. Browsers cannot parse TSX directly; JSX transformation is necessary for this typed syntax, or authors can use the existing h() API and plain JS. The same-origin import map routes npm subpath specifiers to an allowlist of installed ESM assets. Its hash is allowed under CSP, and client.js is external. There is no JSX runtime compiler, VDOM, Lume.js, automatically generated endpoint, or hidden reconciliation. The optional esbuild bundle in npm run build produces one minified module from the same compiled component and behavior. It is not needed for native ESM.

## Previously observed results (Dec 23, 2026)

Two complete runs before the cloud scratch reset: eight checks in each of Chromium 158.0.8127.0 (Sparticuz) and Firefox 162.0.1, all 16 passed, twice. Recovered source was reconstructed from tool input and patches. See RECOVERY.md for provenance. After rebuilding the clean consumer from the pinned source on Dec 23 at 16:50 UTC, the complete restored matrix passed 16/16 again; result.json is the new actual machine-generated browser run, not reconstructed output. Both the npm pack SHA256 and shared compiled module SHA256 matched the originals exactly; all 18 newly installed source/typing/manifest blobs also matched the previously queried pinned GitHub SHAs. Both browser versions and every reported payload total were reproduced. The regenerated package-lock.json pins the restored consumer dependencies.

1. Static page has zero script tags and JS requests.
2. JavaScript disabled: empty state, native Enter/Space keyboard disclosure, no cart JSON request, full server-rendered cart navigation.
3. Delayed JSON: empty SSR content exists first; populated DOM matches server-generated HTML after parsing. Exact compiled module served bytes match local module. Unsafe-looking names/attributes remain text, no injected image/dialog. Summary retains focus. CSP holds without unsafe-inline/eval.
4. HTTP 503 retains fallback and displays retry; retry works, refresh button retains focus.
5. Malformed data rejected; retry works.
6. The client calls abort on overlap. The test checks latest content after the original deadline and another refresh. It does not assert transport cancellation or server work stopping.
7. Synthetic fault injection strips AbortSignal from cart fetches. The stale body is observed and the final DOM stays current. Server delays favor the newer request, but the harness does not timestamp completion order.
8. Optional bundle produces same rendered DOM, focus, CSP with one JS script.

No JS-enabled page errors/dialogs/CSP violations in the completed runs. Earlier Firefox-only favicon warning was fixed by allowing same-origin images and replying 204 for /favicon.ico.

| Variant | JS requests | Decoded bytes | Gzip bytes (computed per asset) | Actual Brotli response body | Browser-reported transferSize |
|---|---:|---:|---:|---:|---:|
| Static (no enhancement) | 0 | 0 | 0 | 0 | 0 |
| Native ESM | 9 | 24,824 | 9,623 | 8,009 | 10,709 |
| Optional minified bundle | 1 | 6,247 | 2,738 | 2,447 | 2,747 |

Both engines reported the same totals across the original runs and the recovered verification; result.json contains the final actual measured resource entries. Actual compressed JS responses on cold loopback, new contexts and no-store module responses. Gzip separately computed. Resource Timing transferSize includes browser-reported overhead (not packet capture); excludes HTML, import map, JSON, fonts/styles and other resources. Not library-only payload or competitor performance ranking. Zero runtime dependencies does not imply zero browser bytes: unbundled modules impose requests and unminified source/comment bytes. The optional bundle reduces those costs without becoming a requirement.

## Boundaries and recommendation

The module starts its first fetch on page load, even if the user never touches the cart. The initial empty state is synthetic. A production cart with unknown contents should offer a neutral “View cart” fallback until it has an authoritative count. The stable full-cart link is outside the replaceable region, but the template's “Start shopping” and “Go to cart” links are inside it and can lose focus on a refresh.

Fixed local template, narrow validated prop records, normal HTML escaping. The app explicitly inserts rendered markup into innerHTML (a trusted HTML sink); this is not a sanitizer or arbitrary markup injection primitive, does not validate URL/CSS/handlers/raw HTML/srcdoc. Trusted Types enforcement untested; do not bless arbitrary HTML with a universal policy. CSP restricts scripts and connections to same origin plus static import-map hash. Do not send server secrets to browser.

Real authenticated cart must authorize every request, apply appropriate private/no-store caching, request validation and CSRF protection on mutations. Fixture endpoint has no auth or mutations. No production security/accessibility certification.

Replacing the display region replaces its descendant nodes. Recorded focus preserved on controls **outside** that region, not arbitrary focused descendants, edit selection, event listeners, nested islands or client-local state. Use smaller target regions, delegated listeners or established client UI when needed. No lazy activation registry, compiler, auto-routing, custom directives, signals, hydration or event replay needed. Idle/viewport/media loading triggers are potential future recipes, not proven here.

First ship an optional shared-component recipe using native progressive enhancement. Consider a small separate client helper only if multiple real examples demonstrate repeated lifecycle/loading-trigger complexity and measured value. Do not claim general islands parity or introduce hydration machinery merely for feature-count competition.
