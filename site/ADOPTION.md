# Building the SSR site with Lume Docs 0.39.2

The actual Lume SSR documentation site now pins the separate Lume Docs build tool at [ae55d6d8423d23f1f807442c7e0b82aef8016616](https://github.com/sathvikc/lume-docs/tree/ae55d6d8423d23f1f807442c7e0b82aef8016616) (0.39.2), replacing [46565750261117ff8d3267f98f3086e44ce87618](https://github.com/sathvikc/lume-docs/tree/46565750261117ff8d3267f98f3086e44ce87618) (0.21.0). The renderer itself stays at 0.7.2, independent and unpublished. This is a local build and preview proof, not a deployment.

The generator's [vendored SSR provenance](https://github.com/sathvikc/lume-docs/blob/ae55d6d8423d23f1f807442c7e0b82aef8016616/vendor/ssr/provenance.json) pins this exact renderer base, [22de1abe](https://github.com/sathvikc/lume-ssr/tree/22de1abe3a34cd544fa9e8238c6bc9c2bb13d72c). All five vendored source/license hashes match the source of the package being documented. The generator builds HTML with that vendored subset; the site's existing body search loads its pinned [Lume.js 2.8.0 subset](https://github.com/sathvikc/lume-docs/blob/ae55d6d8423d23f1f807442c7e0b82aef8016616/vendor/lume-js/provenance.json). These are separate build artifacts, not a circular workspace install. Neither Docs nor Lume.js becomes an SSR runtime dependency. Reading pages and the not-found page remain script-free. No new configuration is necessary, and optional code-copy was not enabled.

## What changed

We built the exact original site with each generator's locked dependency graph before editing the site. At both bases the 15 reading-page HTML files are byte-identical across the two generators. The generator-only diff adds the shared runtime and its license and changes only four existing files: 404, search HTML, search app JS and site CSS. No file or route disappears. The new 404 offers a native search link and restrictive policy. The existing Markdown/theme/navigation works with the new generator.

The only site content edits correct the stale 0.6.2 version on the landing, quick start and FAQ to the actual 0.7.2 development version. This changes those three HTML pages and the prose search index. The 33 configured external example/guide files are byte-identical at the prior verified external reference `76137e0` and current SSR base. The reference stays pinned rather than churning accurate links.

| Check | 0.21.0 | 0.39.2 |
| --- | ---: | ---: |
| Actual reading pages | 15 | 15 |
| HTML including search and 404 | 17 | 17 |
| All files (includes two hidden metadata files) | 31 | 33 |
| Local links/assets checked, each mount | 759 | 761 |
| Local fragments checked, each mount | 346 | 346 |
| Public paths checked by actual preview GET and HEAD | 29 | 31 |

The real source-link audit also checked 15 unique branch page-source targets, 44 unique mapped pinned URLs and 13 pinned Markdown heading fragments. All previous page IDs are preserved. The eight existing screenshot files are byte-identical; the examples page's actual image loads with its alt text, and all direct screenshot links pass byte checks. No new screenshots or duplicate assets were added.

Source CLI check/build and the independently installed packed candidate check --all-links/build succeed at root and /lume-ssr/. The packed candidate yields the exact same output bytes as the locked source build at both mounts. The actual CLI preview returns correct 200/body bytes and HEAD for every public file, and 404 for a missing route. With no chosen host there is no canonical URL or sitemap. With a deliberately synthetic example.test host, old/new each produce the same 15 canonical and sitemap URLs at both mounts; search/404 are excluded. This site has one development branch and no enabled legacy aliases, version collections or translated/RTL routes, so none were invented for the migration.

## Actual browser and search

Chromium 156.0.8078.4, Playwright Core 1.64.1, Node 24.24.0. On both mounts and on the actual root/subpath search page, all 156 original result nodes remain the same nodes. Nine checkpoints compare exact visible and ordered result hashes/status, including renderToString (10 matches), sequenceResponse (7), Suspense (15), cookie (3), no result, equivalent case/space query, clear and an actual keyboard result link. Across the eight query changes, child-list additions and removals each fall from 1,248 to 80 in this workload: old app appends the entire ordered list, new Lume repeat moves the necessary nodes. This is evidence of fewer observed DOM moves, not a speed guarantee.

The old search resets to an empty query on keyboard-result/back; the new search restores sequenceResponse and its exact seven matches. pageshow.persisted was false, so do not claim native BFCache coverage. JavaScript disabled leaves all 156 result links usable and hides enhancement controls; aborting the latest Lume runtime request produces the same static fallback. Native keyboard skip and navigation work without reading scripts, and Space on search Clear focuses the native query input. Actual CSP stops a controlled fetch before it reaches the local server and blocks an inline script. Normal tested interactions had zero unexpected console/page errors or outside requests. The injected Axe scanner uses a separate CSP-bypass context only for accessibility testing.

All 17 actual HTML routes on both mounts were scanned in old and new variants at 320px/light and 1280px/dark: 136 Axe Core 4.11.1 scans, zero detected violations, no page-level horizontal overflow at the tested widths, and the same four incomplete color-contrast instances per variant (partially clipped horizontal table cells in Examples and Plugins). Targeted manual browser checks of the 20 actual old/new affected text samples after scrolling them into view give flat computed foreground/background contrast ratios 7.10–14.93. These scoped checks are not a WCAG, screen-reader, physical-device or cross-browser certification.

## Real transfer and cost

Whole static site bytes below sum independently compressed textual files (gzip level 6, Brotli quality 4) and unchanged binary assets, including the existing screenshots. This is not CDN or browser transfer.

| Mount | Identity old → new | Gzip old → new | Brotli old → new |
| --- | ---: | ---: | ---: |
| Root | 550,216 → 572,030 | 343,447 → 352,245 | 342,688 → 351,723 |
| Subpath | 555,661 → 577,493 | 343,617 → 352,415 | 343,083 → 352,080 |

The actual controlled browser transfer compares cold full page bodies and loaded assets (including the examples page's image) against server and Resource Timing bytes. Root figures:

| Route | Identity old → new | Gzip old → new | Brotli old → new |
| --- | ---: | ---: | ---: |
| Home | 11,573 → 12,963 | 4,323 → 4,796 | 4,205 → 4,695 |
| Examples | 54,467 → 55,857 | 41,710 → 42,186 | 41,607 → 42,100 |
| Search | 106,838 → 127,403 | 32,374 → 40,436 | 32,174 → 40,505 |

Subpath cold gzip is home 4,332 → 4,806, examples 41,721 → 42,197 and search 32,416 → 40,478. Reading has no JS request; the shared CSS grows from 5,936 to 7,326 raw bytes. On cold search the old app JS is 911 gzip bytes; new app plus exact Lume subset totals 8,453 (3,164 + 5,289). This explains most of the 8,062-byte additional cold search cost. Both use original source and markup rather than a different app. This upgrade adopts the maintained generator and its real Lume workflow, adds history restoration and reduces observed moves; it is **not a size reduction**. With the controlled local max-age=3600 policy, all 36 same-route warm navigations transfer zero HTTP body bytes, not a GitHub Pages cache guarantee.

Full-process build/check comparisons use identical original site inputs, alternating old/new four pairs per command and mount. Preview startup has three alternating pairs per base and measures spawn to first actual successful root HTTP response. Linux direct process RSS sampled every 10ms (startup RSS at readiness). Medians, local milliseconds / MiB:

| Operation | Root old → new | Subpath old → new |
| --- | --- | --- |
| Check | 551/93.1 → 616/93.2 | 513/93.5 → 492/92.9 |
| Build | 618/94.3 → 570/93.9 | 748/93.6 → 691/94.6 |
| Preview ready | 398/59.8 → 396/60.8 | 390/59.9 → 469/61.1 |

The raw samples vary on this shared machine; no general speed, memory or startup improvement is established. Reading/browser load samples and actual transfer are in the receipt, not a production latency SLA.

## Reproduce

Use the [normal local build instructions](README.md) with the exact historical 0.39.2 checkout ae55d6d8423d23f1f807442c7e0b82aef8016616 and its corresponding tarball (current build instructions may pin a later version). The old exact generator must be cloned separately at 46565750261117ff8d3267f98f3086e44ce87618 and npm ci run in it. Both generator CLI paths must be outside the renderer repository. Obtain a disposable baseline SSR source from the exact 22de1abe3a34cd544fa9e8238c6bc9c2bb13d72c revision (e.g. git archive into a temporary directory); the candidate is this checkout. If the checkout is shallow, fetch the exact 76137e05f03a442d5ae109c05f99b4aa2dd9b5cc external reference so the audit can verify its content.

Install playwright-core@1.64.1 and axe-core@4.11.1 in a separate temporary tools directory, and use the official Chrome for Testing headless shell 156.0.8078.4. Python 3 is required for the existing CLI preview audit.

```sh
node site/adoption.mjs /path/to/baseline-ssr \
  /path/to/old-generator/src/cli.js /path/to/new-generator/src/cli.js \
  /path/to/installed/node_modules/.bin/lume-docs \
  /path/to/tools/node_modules/playwright-core/index.mjs \
  /path/to/chrome-headless-shell /path/to/tools/node_modules/axe-core/axe.min.js
```

The command creates temporary output snapshots, uses the existing verify.py preview audit, performs the browser/transfer/contrast/fallback and process checks and prints a JSON receipt. Use disposable copies: it rebuilds their ignored local site inputs/output. [Recorded evidence](adoption-evidence.json) includes actual source/packed build and preview checks, the full main browser run and targeted supplemental checks (implemented in the same replay), exact package/vendor provenance, per-route transfers and raw process samples. No generated site output or new runtime dependencies are committed.

Generator tarball SHA-256: old f2e6750cc064ddc6e61b26aab3e6c8537d0acdab4d7d2c68c12017173389444f; new 24b50c8e6d0fde076038491e7691f4c20bcf20c6a42af7a13cf71242bed66190. Strict SSR runtime tests pass all 205 on Node 18.20.8 and 24.24.0. The renderer's npm archive stays byte-identical at SHA-256 2cb5b1dc600af2a31f58435c1fa736fb7f42c1eb6458ab3dda0349d30f82e696. No SSR release number change, no app/renderer/Docs/JS runtime edits, no deployed site.
