# Installed server bundle footprint (0.10.1)

**Decision:** no package change. Named ESM imports already shake off unrelated code in the tested bundlers. The root and documented subpaths have effectively identical standalone footprint. Keep the existing package layout and native rendering choices rather than introduce narrow entry points or annotations for trivial savings.

This measures server/worker code, **not browser download size**. Each small generic Fetch handler starts from the installed package, not copied sources or a hand-written renderer. The 16 fixtures cover escaping, fixed trusted root values, sync elements, automatic/development JSX, ordered streaming, resolved and progressive responses, opt-in warnings, mixed entry-point identity and app-plugin setup, dynamic namespace lookup and unused import. A native buffered Response is a separate comparison, not an equivalent cancellation/streaming API.

## Production bundle bytes

Linux x64, Node24.24.0, exact installed SSR0.10.1 (approved commit `e4f2d211161990863c89f3f39aa5c8967b6790b9`, 80,399B archive SHA-256 `d82048e112e5cfcf7171015772d033ee96add7d1e2b955523a43c6c744ef36ca`). esbuild0.28.2 ESM, Rollup4.53.3 with node-resolve16.0.3 and the same esbuild minifier, Vite5.4.21 SSR production build with its locked esbuild0.21.5. All target ES2022. The table shows minified raw/gzip level9/Brotli quality11 bytes for the worker-oriented configurations, including the entire fixture entry. These are offline compressed file sizes, not timings or measured network transfer.

| Entry | esbuild browser | Rollup worker | Vite bundled worker |
| --- | ---: | ---: | ---: |
| escapeHtml (root) | 880/530/444 | 879/528/441 | 881/527/439 |
| renderToString trusted root | 1,760/925/812 | 1,660/870/760 | 1,662/867/757 |
| h + renderToString | 6,371/2,828/2,531 | 6,291/2,787/2,491 | 5,979/2,627/2,370 |
| Automatic TSX | 6,495/2,872/2,560 | 6,418/2,829/2,530 | 6,105/2,672/2,403 |
| Development JSX runtime | 6,599/2,890/2,586 | 6,494/2,843/2,552 | 6,181/2,687/2,424 |
| Native buffered Response | 6,400/2,838/2,538 | 6,320/2,798/2,504 | 6,008/2,638/2,379 |
| sequenceResponse | 8,727/3,822/3,427 | 8,818/3,841/3,441 | 8,818/3,839/3,439 |
| htmlResponse resolved | 9,916/4,295/3,885 | 10,014/4,310/3,907 | 10,016/4,313/3,904 |
| htmlResponse progressive | 10,665/4,560/4,120 | 10,774/4,579/4,138 | 10,776/4,579/4,137 |
| Opt-in a11y | 8,543/3,644/3,242 | 8,488/3,601/3,212 | 8,173/3,443/3,094 |
| Mixed root/subpaths and app plugin | 6,964/3,067/2,742 | 6,885/3,022/2,702 | 6,570/2,864/2,571 |
| Dynamic namespace | 16,698/6,773/6,043 | 16,709/6,742/6,032 | 16,770/6,778/6,059 |
| Unused import (app-only output) | 84/97/79 | 84/97/79 | 86/98/71 |

The full [build receipt](bundle-results.json) records 112 builds: 16 fixtures × seven configurations (including esbuild and Rollup node targets, Vite node bundled and default SSR externalization), unminified sizes, SHA-256, retained modules and external imports. All 96 standalone bundles contain only the fixture and used modules from Lume-SSR, with zero remaining imports. In standalone builds, the paired root and subpath imports have the same minified raw bytes; compressed sizes differ by at most a few bytes (10B Brotli for one pair). Vite's ordinary SSR build externalizes package dependencies by default; its renderer-using entries are only 165–596B minified raw (159–384B gzip, 128–309B Brotli) because they still import the installed package, so they are **not** standalone bundle measurements. See [Vite SSR externals](https://v5.vite.dev/guide/ssr#ssr-externals).

Only the progressive/response implementation or dynamic namespace lookup retains the swap script source. Passing `progressive: false` selects the resolved behavior at runtime, not an independently tree-shakeable implementation. The existing native buffered Response approach produces the same observed HTML and typical content type here without retaining the stream implementation; it waits for rendering before constructing the Response, so status, error and cancellation behavior differs. Do not change the established streaming API merely to specialize a runtime option. Normal sync/ordered handlers contain neither swap source nor optional diagnostic code. The optional warning fixture registers once and counts local sequential requests solely for observation.

A dynamic namespace retains the public API by design. The unused bare SSR import drops all renderer modules. An actual app-side registration import survives ordinary shaking and shares the same SafeString identity/registry across root and subpath imports. The deliberately unsafe global Rollup `moduleSideEffects: false` control strips the app's bare plugin setup and changes its output. Don't use global side-effect removal to force smaller bundles. See [esbuild tree shaking](https://esbuild.github.io/api/#tree-shaking) and [Rollup module side effects](https://rollupjs.org/configuration-options/#treeshake-modulesideeffects).

## Runtime proof

The [HTTP receipt](node-http-results.json) compares every actual bundle with the exact unbundled installed source in isolated Node18.20.8 and24.24.0 processes. Each host: 112 bundles, 462 real loopback HTTP GET/HEAD responses (231 bodyless HEAD), plus 16 independent unbundled controls. All statuses, selected headers, HTML bytes and ordered stream chunks match. Independent literal assertions cover hostile-looking escaped text/attributes, ordered chunk order, nonce-protected progressive markup, mixed plugin registration, the a11y warning count and dynamic lookup. The [source response receipt](source-responses.json) preserves actual bodies and metadata. Strict TypeScript5.9.3 checks the installed automatic JSX entry in NodeNext and Bundler.

The [worker receipt](worker-results.json) executes 24 standalone bundles (eight representative entries × three worker build tools) in Miniflare5.20261217.1 / workerd1.20261217.1 (binary reports workerd 2026-12-17), compatibility date December17, 2026, with Node compatibility flags explicitly disabled. An independent runtime control reports process and Buffer undefined and an incoming request signal present. All 96 local HTTP GET/HEAD responses match the native source; outbound requests are refused. The esbuild browser-platform control rejects a Node builtin, not silently polyfilled. No hosted edge deployment, browser execution, network throughput, production cold-start, cost or arbitrary namespace-elimination claim.

## Reproduce

Linux x64, Node24.24.0 and npm. In a clean temporary consumer, use the supplied exact [tool lock](package-lock.json) and the approved 0.10.1 archive. This tooling is not installed by or shipped with Lume-SSR.

```sh
demo="$(mktemp -d)"
npm pack --pack-destination "$demo"
cp -r bench/bundle-footprint/{fixtures,package.json,package-lock.json,build.mjs,verify-one.mjs,verify-all.mjs,verify-worker.mjs} "$demo/"
cd "$demo"
npm ci --ignore-scripts --no-audit --no-fund
./node_modules/.bin/tsc --strict --module NodeNext --moduleResolution NodeNext --target ES2022 --jsx react-jsx --jsxImportSource lume-ssr --noEmit fixtures/auto.tsx
./node_modules/.bin/tsc --strict --module ESNext --moduleResolution Bundler --target ES2022 --jsx react-jsx --jsxImportSource lume-ssr --noEmit fixtures/auto.tsx
node build.mjs > bundle-results.json
node --unhandled-rejections=strict verify-all.mjs > node-http-results.json
node --unhandled-rejections=strict verify-worker.mjs > worker-results.json
```

Run against the pinned archive, not a later version. The output directory and emitted syntax-only TSX probe are temporary. Preserve default tree-shaking settings; the negative controls intentionally demonstrate why stronger blanket removal is not safe. Our threshold for an implementation change was an actual import/runtime defect or at least 1KiB raw and 10% gzip reduction in two real adopter bundles across bundlers, while retaining behavior. The existing baseline is already small for these isolated inputs and no such correction is justified. The full build receipt reproduced byte-for-byte in a fresh offline locked install. Strict221 core tests pass on both Node versions; a fresh npm pack is the exact same 0.10.1 archive above. No runtime/API/version/dependency change.
