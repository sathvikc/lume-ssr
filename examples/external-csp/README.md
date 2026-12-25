# External swap script experiment

**Not a supported renderer API or deployment recipe.** If your policy permits same-origin scripts but prohibits inline scripts, use `progressive: false` today. Ordinary HTML remains usable without a client driver.

We tested one small alternative: each complete streamed replacement template is followed by the same external classic script. It locates the preceding template and replaces only a unique live target. No global swap function, observer or evaluation of a data string.

## What a real browser did

With the same local page, Chrome for Testing 156.0.8078.4 under an actual `script-src 'self'` policy:

| Output | Emitted HTML bytes | Additional driver body bytes written |
| --- | ---: | ---: |
| Existing nonce-authorized swaps | 1,625 | 0 |
| Experimental external swaps | 1,257 | 532 |
| Buffered, scripts disabled | 610 | 0 |

The initial external delivery used 1,789 body bytes including the driver (164 more than the nonce path), excluding HTTP headers, framing and compression. The browser requested the same driver URL once for three classic scripts on this local page. The request interception used to keep the test loopback-only disables normal HTTP caching; this is **not** a warm-cache or production performance measurement.

The external version matched the nonce version's final parsed DOM in the tested flow. Independent and nested regions updated, replaced fallbacks retired their pending work, and text containing markup stayed escaped. A labelled input outside the swapped regions kept its edited value, node and focus. Missing/duplicate destinations did not replace unrelated elements.

There are tradeoffs:

- Holding the first driver response blocked parsing later replacements even after the server had emitted every byte. Releasing it let later replacements complete in order. Do not simply add `async`: nested replacements need an available parent marker. `defer` postpones execution until parsing ends.
- A missing driver (404), blocked script or disabled JavaScript leaves fallback text visible. The 404 case attempted three driver requests in this run. The buffered path needs none.
- With inline styles prohibited, the temporary div uses ordinary block layout; the external swap still worked in this fixture. The existing layout limitation remains.
- Late recovery, fatal response failure and client disconnect were exercised. Canceling the HTML stream while the driver was held did not establish that the separately requested static resource stopped sending bytes.

## Why not ship it

A public external-script option would need a stable versioned protocol, deployment/asset contract and behavior verified across browsers. Rewriting private output chunks is fragile and is **not** a supported way to add it. For now use authorized nonce swaps or resolved HTML; there is no mandatory client dependency or new public API.

A same-origin-only script policy prohibits the tested inline scripts, but is not inherently stronger than a nonce-based strict CSP. All templates use the existing trusted markup model; this is not a sanitizer or security audit. No Safari, Firefox, assistive-technology or hosting claim.

## Reproduce the experiment

From the repository checkout, pack the exact 0.4.0 renderer and use an isolated consumer. Supply Playwright 1.64.1 and the [separately verified Chrome executable](https://github.com/sathvikc/lume-docs/tree/4f3298e9fe507486d8da382b5fa39c81ab1e68fb/examples/external-docs/rtl-versions).

```sh
tarball="$(pwd)/$(npm pack --silent)"
demo=$(mktemp -d)
cp scripts/check-external-swaps.mjs examples/external-csp/driver.js "$demo/"
cd "$demo"
printf '{"private":true,"type":"module"}\n' > package.json
npm install --offline --ignore-scripts "$tarball"
node --unhandled-rejections=strict check-external-swaps.mjs /absolute/path/playwright/index.mjs /absolute/path/chrome-headless-shell "$demo/driver.js"
```

The script uses the existing installed renderer and an intentionally frozen, fixture-only conversion of its exact 0.4.0 chunks. It checks the actual private helper and replacement suffix before converting them. [Recorded sample](evidence.json). The test driver and script are not shipped in npm.

References: [CSP script-src](https://www.w3.org/TR/CSP3/#directive-script-src), [classic script parsing](https://html.spec.whatwg.org/multipage/scripting.html#the-script-element), [document.currentScript](https://developer.mozilla.org/en-US/docs/Web/API/Document/currentScript).
