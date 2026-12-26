# A configurable document viewport

Before 0.8.0, the document helper always generated one fixed viewport. Adding another in the head creates two tags; manually constructing the entire shell avoids that but duplicates the helper's charset, language, escaped attributes and async slot composition. The [CSS Viewport draft](https://drafts.csswg.org/css-viewport/) describes viewport directives; [WebKit's edge-to-edge layout guide](https://webkit.org/blog/7929/designing-websites-for-iphone-x/) demonstrates viewport-fit=cover with safe-area CSS. The goal is to specify one viewport without duplicating the shell, not to repair browsers' viewport handling.

The installed 0.8.0 package accepts a string or false; undefined generates the old literal. False removes the entire generated tag, leaving charset first. It does not remove a viewport supplied in head. An empty string emits an empty content attribute. Values are escaped, including accidental SafeString input at runtime, not validated. Leave zoom enabled and handle safe-area insets in application CSS.

## Reproduce

Pack the exact baseline 15d177f76e2692dcb5e2e69fcd5f4c769a95f85f and the candidate in distinct directories. Extract the baseline tarball and install the candidate in a temporary consumer. Copy check.mjs into the consumer, then run:

```sh
node check.mjs /absolute/baseline/package/src/index.js /absolute/playwright-core/index.mjs /absolute/chrome-headless-shell
node /absolute/repo/bench/document-viewport/default.mjs /absolute/baseline/package/src/index.js /absolute/consumer/node_modules/lume-ssr/src/index.js
```

The checked-in receipts use Node24.24.0 and Chrome156.0.8078.4 with JavaScript disabled. They cover actual loopback HTTP, desktop and mobile emulation at 390×844. The native HTML comparison shares the same content and CSS; whitespace differs intentionally. The duplicate baseline happens to have the same layout in this browser, so this is a single-tag composition improvement, not a demonstrated duplicate-layout defect.

| Mobile case | Tags | Layout width | Scale | HTML bytes |
|---|---:|---:|---:|---:|
| Default, old or new | 1 | 390 | 1 | 402 |
| Duplicate in old head | 2 | 390 | 1 | 494 |
| Override | 1 | 390 | 1 | 422 |
| Manual native cover | 1 | 390 | 1 | 385 |
| Omit | 0 | 980 | 0.398 | 327 |
| Manual native omit | 0 | 980 | 0.398 | 293 |
| Omit and supply own head tag | 1 | 390 | 1 | 419 |
| Malformed | 1 | 980 | 0.398 | 389 |

The candidate and manual controls agree on viewport width, scale, media-query color and computed padding. The quoted hostile/control-character case parses as one content attribute, with the browser's native CRLF and NUL normalization; no scripts appear. Both runs produced byte-identical browser receipts. All emulated safe-area insets measured zero: no physical cutout, Safari/PWA, virtual-keyboard or cross-browser guarantee.

Default markup is byte-identical for three synchronous and asynchronous sample documents, in addition to the core regression tests. The timing receipt records eight alternating old/new pairs and A/A controls, 100,000 tiny default documents per measurement: median 56.27 ms old and 61.47 ms new, paired +7.15% (A/A +3.13%). This is a tiny synthetic document workload on a shared host; it indicates possible small overhead, not a speed gain or application performance claim. The archive grows from 76,613 to 77,009 bytes including API documentation and changelog.

Both strict Node18.20.8 and Node24.24.0 suites pass 206 tests. The installed package compiler suite passes TypeScript5.4.5/5.9.3, both resolution modes and all three JSX transforms. The existing public types accept the new option through the root and render subpath, with negative checks for true, promises and trusted markup. The exact existing site generator pin ae55d6d builds and previews both mounts; 17 HTML files, 763 local links/assets, 348 fragments and 31 GET/HEAD checks per mount. The generator's independent vendored renderer remains unchanged. No release or deployment.
