# Comparative cart workflow (experimental)

Use the same source from the selective-enhancement example for Lume-SSR and
jsx-async-runtime (JAR). The server's native JSON and fragment alternatives
are also included. HTMX is a fifth optional comparator, using a normal
GET/target/sync setup and its actual ESM distribution.

From a checkout of this prerelease branch:

```sh
root=$(pwd)
scratch=$(mktemp -d)
npm pack --pack-destination "$scratch" --ignore-scripts
cd "$scratch"
cp "$root"/examples/selective-enhancement/* .
cp "$root"/bench/adoption/{jar.mjs,htmx.mjs,tsconfig.jar.json,browser-check.mjs,package.json,package-lock.json} .
npm ci --ignore-scripts --no-audit --no-fund
npx tsc -p tsconfig.json
npx tsc -p tsconfig.jar.json
npx playwright install chromium firefox
node browser-check.mjs
```

The manifest expects the exact local prerelease tarball. Run in an empty
scratch directory; if a later npm version packs different bytes, regenerate
the local lock after verifying the source commit. The lock is for the
comparison consumer only, not the library's runtime. Select a browser subset
with ADOPTION_BROWSERS=chromium or ADOPTION_BROWSERS=firefox; a local Chromium
binary may be provided via ADOPTION_CHROMIUM_PATH. These scripts require
Node 24 for the recorded experiment.

The browser harness verifies a neutral cookie-independent cacheable shell,
three private endpoints, unknown/duplicate fixture cookies, no script static
page, no-JS native form, close before lazy module resolves, first-open and
repeat filter, exact parsed server fragment vs browser-rendered DOM, text
escaping, stable focus, overlapping requests, temporary failure/recovery,
close/reopen, authorization failure clearing old display, and warm asset cache.
Actual response-close events are recorded by the loopback server.

## Observed results · 2026-12-23

The actual alpha.10 npm pack had SHA256
`0289d483cf91c137976ecc0a10aaebebd3d63977e480e4cee4c467211ad32857`.
The example source was copied from that installed package, not the working
checkout. TypeScript 5.9.3 compiled the same view source for both Lume-SSR and
JAR, and Playwright 1.66.1 verified the browser-served compiled module bytes
against the respective server-imported files. Both **Chromium 158.0.8127.0**
and **Firefox 162.0.1** passed all five mode workflows, native no-JS fallback,
the close-before-import probe and the private authority checks. The service
worker, browser extensions and real accounts are absent from this fixture.

All five unopened carts requested only the same 1,132-byte native loader
(398 B Brotli content, browser-reported 698 B transfer) and no data. The static
route had no scripts. Actual cold first-open totals, including that loader:

| Implementation | JS assets | Decoded JS bytes | Brotli JS body bytes | Browser transferSize |
|---|---:|---:|---:|---:|
| Native fragment | 3 | 4,903 | 1,624 | 2,524 |
| Native JSON DOM | 3 | 5,231 | 1,740 | 2,640 |
| Lume shared TSX | 11 | 27,662 | 8,849 | 12,149 |
| JAR shared TSX 4.0.1 | 19 | 38,176 | 12,956 | 18,656 |
| HTMX 2.0.11 | 3 | 174,775 | 33,092 | 33,992 |

The native ESM JS figures use exact installed **unminified** files, including
HTMX's unminified ESM distribution; no optimized library/bundler ranking
follows. All scripts are served with Brotli where accepted. Resource Timing
transferSize is browser-reported rather than a packet count. Results exclude
the page HTML/import map and separate data requests. With a new document in
the same browser context, all variants had zero JS asset network requests and
zero transferSize for cached JS; every first open still fetched private cart
data. Actual uncompressed data response body sizes in both browsers were:

| Endpoint representation | Initial three items | Filtered one item |
|---|---:|---:|
| JSON (native DOM, Lume, JAR) | 206 B | 83 B |
| HTML fragment (native, HTMX) | 213 B | 88 B |

A single cold-open, repeat-filter, and warm-open latency sample per mode and
browser is in [result.json](result.json). The fixture deliberately waits 55 ms
on normal responses and 650 ms on the slow one. Local scheduling, browser
startup, and asset request graph are mixed into these times; do not use them
as a benchmark ranking or extrapolate production performance. Every mode
in both browsers recorded a response disconnect when closing a pending slow
request. The adapter cancelled its timer in that event. Results did not
leave old private rows visible after close or a 401. These observations are
narrower than saying application promises or production backend work
are always cancelled.

## Decision

A native fragment was the lowest-payload tested implementation with no
duplicated view template. If the server can return trusted HTML, use it.
For an existing JSON-only API, typed shared rendering removes template
duplication at the cost of shipping and parsing a renderer. Native DOM is
smaller and avoids a markup sink but maintains a second view. JAR can
produce the same useful shared-component flow: the observed package graph
cost is not proof of a general performance advantage or unique feature.
HTMX can cover this fragment flow and substantially more; a project already
using it need not add a second updater.

This is sufficient evidence for a documented opt-in enhancement recipe,
not a client runtime or general islands API. Validate additional independent
adopter workflows before adding any helper. The five modes implement the same
fixture behavior and input data; this is not a feature or production security
comparison. It does not test layout/scroll preservation inside arbitrary
interactive descendants, Trusted Types enforcement, credential security,
a managed CDN/backend, browser Back/Forward Cache restoration, WebKit,
mobile networks, or a full accessibility assessment.

Primary references: [JAR runtime](https://github.com/jeasx/jsx-async-runtime)
and [JSX documentation](https://www.jeasx.dev/jsx); HTMX
[request synchronization](https://htmx.org/attributes/hx-sync/),
[swap](https://htmx.org/attributes/hx-swap/) and
[security/configuration](https://htmx.org/docs/).
