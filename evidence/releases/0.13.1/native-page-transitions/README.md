# Native page transition proof

[Run the example](../../../../examples/native-page-transitions/README.md). Exact installed Lume SSR 0.13.1 archive: 83,200 B, SHA-256 `8632607214b8ce4aa0b04f5cd7de7f069af801c9f6926ef25d13840be3935357`.

![Inventory page with keyboard focus on View mug](mobile-before.png)
![During navigation, a single mug image in motion over the new page](mobile-during.png)
![Final detail page](mobile-after.png)

These are actual screenshots in Chrome for Testing 156.0.8078.4 at 390 × 844 CSS pixels.

| Scenario (mobile and desktop) | Forward link | Return link | Browser history |
| --- | ---: | ---: | ---: |
| Both pages opt in, no motion restriction | 1 each | 1 each | 1 each |
| Reduced motion | 0 | 0 | 0 |
| Destination does not opt in | 0 | 0 | 0 |

Counts are actual Chrome DevTools CSS animation start events, not CSS declarations. The successful transition has only the named stock-card group animation; no root crossfade or overlapping old and new mug snapshots. All six cases navigate by keyboard, reach the correct heading and focus the next page's ordinary link. No script requests or script tags. Reduced-motion and non-opt-in cases have no running animations; a non-opt-in navigation can briefly report an active transition before it is skipped (seen in an earlier run). The final recorded runs did not show this transient.

Five routes returned 200, one missing route returned 404. Every route carries a CSP with `default-src 'none'; style-src 'self'; script-src 'none'; base-uri 'none'; object-src 'none'`. Actual document sizes are 499 B (list) and 433 B (detail); styled CSS is 1,040 B with the optional transition or 645 B without. These are raw bodies, not network transfer or performance results.

[Raw browser and HTTP receipt](browser-receipt.json) · [Reproduce with Playwright](browser.py). Copy the script into the temporary installed consumer next to server.mjs and run:

```sh
python browser.py /path/to/chrome-headless-shell > browser-receipt.json
```

No Firefox/Safari/device coverage, performance or accessibility conformance claim. Core tests: 250 passed on Node 24.24.0. Package contents and version unchanged.
