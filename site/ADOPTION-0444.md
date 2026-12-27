# Building the SSR site with Lume Docs 0.44.4

The documentation site now pins the approved [Lume Docs 0.44.4 build tool](https://github.com/sathvikc/lume-docs/tree/fa6f21fd145243938b00dc42a1e9a33649527500), replacing 0.44.0. The reason is an actual reading-site improvement: long table cells can wrap on narrow screens, keeping more keyboard-focused links in view. No authored page, theme configuration, link pin or screenshot change is needed. Static build and preview remain the normal publishing workflow. The independently usable SSR 0.10.1 package is unchanged.

## What improved on this site

The same current SSR source at [57823d3](https://github.com/sathvikc/lume-ssr/tree/57823d3f92d34ffcac59476ad1ca08e23795eee0) was built with both locked source CLIs and separately installed packed CLIs. The root and `/lume-ssr/` builds each contain the same 36 paths; source and packed outputs match exactly within each version. **Only `_lume/site.css` changes between versions** (the upstream `td{overflow-wrap:anywhere}` rule and its comment). All HTML, heading IDs, links, search files, screenshots, custom theme CSS and output metadata are byte-identical. The 35 configured external source files exist at the unchanged exact reference. The source inspection report is unchanged. The newer copied-heading-link and config-default-export fixes do not require a migration for these inputs.

Actual sandboxed Chrome 156.0.8078.4 / Playwright1.64.1, with JavaScript disabled on reading pages: Tab through the 23 links in the examples table in their actual order. A link counts as horizontally visible if every text rectangle fits inside the table's visible horizontal region and the viewport at focus.

| Browser viewport (both mounts) | 0.44.0 | 0.44.4 |
| --- | ---: | ---: |
| 320px, fully visible focused links | 12/23 | **23/23** |
| 320px, table scroll width / client width | 317 / 288px | 288 / 288px |
| 1280px, fully visible focused links | 23/23 | 23/23 |

The old narrow examples page also had two incomplete Axe color-contrast checks on clipped links at each mount; the new page has none. All 24 scoped Axe Core4.11.1 scans (home, examples and search, two widths/versions/mounts) had zero reported violations. This is tested link geometry and scanner behavior, not WCAG certification, physical iPhone or assistive-technology coverage.

The [full receipt](adoption-0444-evidence.json) records 136 JS-off route snapshots (all 17 real HTML routes at 320px and 1280px across both versions and mounts), identical DOM state and no horizontal document overflow. Every reading page and 404 remains script-free. All eight enhanced search contexts preserve the same 163 keyed result nodes, result order, status, no-hit behavior and query/case/spacing equivalence (renderToString 10, sequenceResponse 7, Suspense 16, cookie 3). Clear restores focus to the empty query; keyboard navigation and Back restore the query, seven results and focused link. Blocking the runtime leaves the usable static list; no unexpected errors or outside requests. Eight actual gallery contexts retain the single initial screenshot request, alt text, dimensions and keyboard navigation to the receipt and report images.

## Static, request-time and watched delivery

All eight actual check/build/CLI preview combinations passed 17 HTML pages, 779 local links/assets, 361 fragments, 34 GET and HEAD byte checks and a missing-route 404 per combination. A host was not configured, so no canonical/sitemap appears; there is no deployment.

Both installed generators' optional loopback `serve` CLI and public Node API with startup prerender of the exact reading routes `/` and `/docs/api-streams/` were tested against their own static builds at both mounts. Eight server configurations, 68 GET/HEAD checks each, with exact body/content length/status (including 404), plus missing-route and search-query checks. Neither request-time method writes static output. This tests the existing local server, not a public hosting or dynamic application feature.

Four isolated actual watched-preview projects used the real site's sources and config. A malformed frontmatter edit reported a rebuild failure and retained the exact last-good response, revision and output. A valid edit triggered a real browser reading-page reload; restoring the original source reloaded again and restored every static file exactly. The search page never received the development-only refresh script, and static files never include it. No config change or new authoring workflow is required.

## Bytes and provenance

The generator archive is 292,420→294,414B; it is a build tool, not browser content. Its separately vendored SSR0.8.0 and Lume.js2.8.0 subset remain byte-identical. Source/packed vendor files match their declared hashes; the five SSR files were checked against upstream commit `b94009949937201f5140b0eb110042f7ffd2b7d1`. The Lume.js npm2.8.0 archive and original global distribution match their pinned hashes; the generated 12,820B subset matches its previously reviewed vendor file (SHA-256 `cef1dc51cdd3d734a318fe86385d5a9f251f0edfd226006c1d211fb551ca2cef`). Search's other script remains 8,384B: together 21,204 raw / 8,453 gzip / 8,617 Brotli bytes. No change to Lume.js or the generator's vendored renderer.

Whole generated site, independently compressed text files (gzip level6, Brotli quality4), binary screenshots unchanged:

| Mount | Raw old → new | Gzip old → new | Brotli old → new |
| --- | ---: | ---: | ---: |
| Root | 642,942 → 643,042 | 411,514 → 411,556 | 411,053 → 411,098 |
| /lume-ssr/ | 648,504 → 648,604 | 411,700 → 411,742 | 411,269 → 411,314 |

Actual cold browser body transfers (36 page loads of the exact generated bytes, server byte counts agree with Resource Timing; HTTP headers excluded). The sole change is +100B raw / +42B gzip / +45B Brotli on the shared CSS, not JavaScript or HTML.

| Route | Root raw/gzip/Brotli old → new | Subpath raw/gzip/Brotli old → new |
| --- | ---: | ---: |
| Home | 12,965/4,797/4,694 → 13,065/4,839/4,739 | 13,226/4,806/4,715 → 13,326/4,848/4,760 |
| Examples | 46,747/32,588/32,509 → 46,847/32,630/32,554 | 47,080/32,601/32,526 → 47,180/32,643/32,571 |
| Search | 134,449/42,556/42,658 → 134,549/42,598/42,703 | 135,961/42,607/42,655 → 136,061/42,649/42,700 |

Home and Examples load zero JavaScript. Search JS bytes are identical. No CDN or speed claim.

Four alternating pairs per command/mount used the actual locked source CLIs. Medians in milliseconds / sampled direct-process MiB on this shared Node24.24.0 Linux host:

| Operation | Root old → new | Subpath old → new |
| --- | --- | --- |
| Ordinary check | 1,926.5 / 94.13 → 2,019 / 94.30 | 1,036.5 / 93.38 → 1,142 / 94.56 |
| Build | 2,370.5 / 94.25 → 2,369 / 94.96 | 1,527.5 / 94.82 → 1,117.5 / 96.77 |

Timings vary with shared CPU availability, and the root audit overlapped the independent SSR compiler suite. No stable speed or memory improvement is claimed.

## Reproduce

Use the [local build instructions](README.md) for the exact new generator and a separate old checkout at `e8300f1dec69554245530dbe413a21082b2dc560`. Run `npm ci --ignore-scripts` in both source checkouts. Pack each and independently install the archives in empty consumers. These two packed consumers resolved the same 92 dependencies; relative to the source locks only the transitive @ungap/structured-clone was 1.4.1 rather than 1.4.0. The source lock is the exact reproducible graph; both produced the same output per version.

Archive SHA-256: old Docs `85c9d0ad3d7e3fdcc1bbc745c9a54591259025e33b23a088e2fc370946ac901f`, new Docs `e04cf8262dc33a93638888b0f2207cfd62c96190b541b01899c0d065cadeb352`, unchanged SSR0.10.1 `d82048e112e5cfcf7171015772d033ee96add7d1e2b955523a43c6c744ef36ca`. The Docs evidence-head `ea95805551d78d44575e573efcc42a103d4338a6` packs to the same archive as the approved product commit.

Also pack the current SSR0.10.1 archive and install it independently, and obtain the exact Lume.js2.8.0 npm tarball (`npm pack lume-js@2.8.0 --pack-destination /path/to/archives`, SHA-256 `b2b36dfae0f9d81d4550f99f267563a769c4125e6879503f3c3875e1feec8429`). If shallow, fetch SSR's exact upstream vendor commit and unchanged external source reference so the audit can verify them. Use Node24, playwright-core1.64.1, axe-core4.11.1, Python3, Linux /proc and Chrome for Testing headless shell156.0.8078.4.

```sh
git fetch --depth 1 origin b94009949937201f5140b0eb110042f7ffd2b7d1 3ad76df9f9feb72b648f0487247a55f9a21f3b59
node site/adoption-0444.mjs /path/to/old/src/cli.js /path/to/new/src/cli.js \
  /path/to/old-installed/node_modules/.bin/lume-docs \
  /path/to/new-installed/node_modules/.bin/lume-docs \
  /path/to/archives /path/to/ssr-installed \
  /path/to/tools/node_modules/playwright-core/index.mjs /path/to/chrome-headless-shell \
  /path/to/tools/node_modules/axe-core/axe.min.js
```

The audit prints the [actual receipt](adoption-0444-evidence.json), writes only ignored site build output and removes disposable watch projects. The historical 0.44.0 and 0.39.2 adoption proofs remain intact. Strict221 core tests and both packed TypeScript5.4.5/5.9.3 suites passed on the unchanged SSR package. No runtime, API, dependency, version, publication or deployment change.
