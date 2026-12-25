# Mixed static HTML benchmark

**Verdict:** Keep Lume SSR 0.4.0 unchanged. It is strong on long text with sparse escapes and competitive on small inventory/doc pages, but it does not win every rendering workload. Kita's corrected adapter led the docs and inventory cases; Preact led dense escapes. A small Lume tuning attempt did not meet its own improvement gate.

This is a second, broader experiment than the existing fixed 100-row table. It measures building and serializing four typed, fictional HTML fragments, not deployed requests, hydration or async streaming.

## What was compared

| Renderer | Actual pinned static API | Relevant scope (not timed) |
| --- | --- | --- |
| Lume SSR 0.4.0 | h / renderToString | Standalone HTML primitive, escaped text by default, optional stream swaps; zero runtime dependencies |
| React + ReactDOM 19.3.1 | createElement / renderToStaticMarkup | Non-hydratable static output here; React's hydration and streaming APIs are separate |
| Preact 11.3.0 + render-to-string 6.8.4 | h / renderToString | Virtual DOM, optional hydration and async/stream rendering APIs |
| Hono 5.0.5 | createElement / toString | JSX within Hono's broader request framework; async JSX/DOM rendering separate |
| Kita Html 5.0.3 | createElement (safe text leaves) | Direct HTML strings, opt-in child escaping and streaming Suspense |

All versions are exact stable registry releases as of this test, apart from the locally installed unpublished Lume package. The common fixture is typed TypeScript, compiled once; the timed path uses the actual classic factories instead of comparing compiler-specific JSX optimizations. All engines build a fresh tree/string each time. No hooks, metadata hoisting, caching or database work.

## Results

Median hot microseconds per page (lower is better), original → corrected adapter run. Both full sets are shown.

| Renderer | Docs | Inventory | Sparse text | Dense text |
| --- | ---: | ---: | ---: | ---: |
| Lume | 27.0 → 25.4 | 56.3 → 57.0 | 47.6 → 51.5 | 247.9 → 249.6 |
| React | 33.8 → 33.7 | 82.9 → 85.7 | 117.8 → 119.3 | 242.0 → 237.7 |
| Preact | 24.5 → 23.4 | 61.5 → 63.0 | 114.1 → 113.4 | 155.2 → 155.5 |
| Hono | 34.0 → 34.3 | 97.8 → 101.4 | 121.5 → 119.9 | 242.5 → 254.6 |
| Kita | 31.0 → 19.4 | 86.0 → 52.2 | 106.6 → 106.6 | 193.1 → 196.4 |

The corrected run is the more practical representation of Kita. Its basic attribute serialization escapes double quotes but does not preserve literal entity spellings such as `&copy;` without additional ampersand encoding. The first adapter copied every attribute object to do this; after the initial measurement we tested a minimal-copy wrapper that produces exactly the same bytes. The separate paired sensitivity reduced Kita docs from 22.37 to 17.03 and 23.25 to 16.58 µs in two runs; inventory from 69.71 to 52.41 and 69.98 to 51.31 µs. We then repeated **every** engine/workload with the corrected adapter and the original seed/counts. This confirmation was decided after the initial results, not independently preregistered.

Lume's corrected medians are about 39,370 docs/s, 17,550 inventory/s, 19,420 sparse pages/s and 4,006 dense pages/s on this single-CPU microbenchmark. The docs case is about 31% slower than Kita; inventory about 9% slower. Sparse text takes about 52% less time than Kita; dense text takes about 60% more time than Preact. These are comparisons within this fixture, not server throughput. For uncertainty, [summary.json](evidence/summary.json) gives the seven round values, 10th/90th quantiles, CPU timing, observed per-operation p50/p95 and bytes for every engine/workload.

HTML is not byte-identical across engines: the dense output is 49,955–50,508 bytes for Lume/React versus 39,867–40,308 for Preact. Equivalent entity spellings cost different bytes; parse5 checked the actual tree rather than treating one engine as an oracle. All 160 outputs preserve their expected namespace, tag, attributes and text, including literal entity-looking data, escaped tags, booleans and conditional elements. See [exact UTF-8 hashes](evidence/checks.json).

### Import and memory

Corrected run medians per isolated process. Initial import is measured after starting Node and loading the shared fixture, not a machine-cold start. The first render is the first workload in the seeded shuffled order (a mixture). Heap is post-GC after import; peak RSS includes the whole process/all four workloads. Neither is a per-render allocation measurement.

| Renderer | Import ms | First mixed render ms | Heap MiB | Peak RSS MiB |
| --- | ---: | ---: | ---: | ---: |
| Lume | 5.23 | 1.93 | 7.67 | 80.87 |
| React | 12.48 | 5.94 | 8.55 | 84.92 |
| Preact | 3.44 | 2.02 | 7.59 | 81.65 |
| Hono | 13.64 | 2.59 | 7.86 | 81.75 |
| Kita | 2.62 | 1.73 | 7.53 | 80.90 |

## What we learned for Lume

A normal CPU profile of 80,000 installed Lume docs renders attributed 2,788 of 14,313 self-samples to h(), 2,106 to escapeDense and 1,339 to escapeHtml; a no-inlining diagnostic confirmed those hot paths. This is attribution, not isolated function cost. The corrected docs comparison met the initial investigation threshold (Lume >20% slower than Kita in six of seven paired rounds).

The candidate avoids rescanning a known clean prefix for short strings by using the first entity's index. Exact outputs matched all 32 Lume variants. Paired docs results were 25.99 → 23.83 µs and 25.05 → 23.30 µs (8.3% and 7.0% less time), below the frozen 15% improvement gate; inventory changed 58.26 → 63.76 and 59.14 → 57.44 µs, dense 239.81 → 248.28 and 235.93 → 242.52. A/A controls also vary. The candidate is rejected, not shipped. [Candidate patch](lume-prefix.patch), [tuning protocol](LUME-TUNING-PROTOCOL.md), [profile summary](evidence/profile-summary.json) and raw paired results are retained.

## Reproduce

The tests used Node 24.24.0, Linux x64, AMD EPYC 9V74 on a shared host with affinity to CPU 2. CPU/memory cgroup limits were unavailable. Each run has seven shuffled engine orders, one fresh sequential process per engine per round, 200 warmups per workload, five fixed-count batches and 200 separately timed pages. The hot loop includes UTF-8 byte-length consumption. See [frozen protocol](PROTOCOL.md) and [post-primary confirmation protocol](SECOND-PROTOCOL.md).

From the repository root:

```sh
tarball="$(pwd)/$(npm pack --silent)"
cd bench/mixed
npm ci --ignore-scripts
npm install --no-save --offline --ignore-scripts "$tarball"
npm run build
NODE_ENV=production node validate.mjs checks.json
taskset -c 2 node run.mjs checks.json primary.json "$tarball"
```

For the corrected adapter, copy this benchmark into a separate scratch directory, apply `patch -p0 < kita-minimal.patch`, install the same lock and tarball, build, validate and repeat the command. Do not edit the frozen original. Substitute an allowed CPU or omit taskset on other hosts. The isolated Lume prefix comparison is reproducible by packing the [candidate patch](lume-prefix.patch) in a separate checkout, installing it and the baseline in separate consumers, then passing their absolute installed `src/index.js` paths plus checks.json to `compare-lume.mjs` (repeat with `reverse`, and compare baseline to itself/two installs). The CPU profile command is `NODE_ENV=production node --cpu-prof profile.mjs`; the second diagnostic adds `--no-turbo-inlining`.

[Primary raw samples (gzip)](evidence/primary.json.gz), [corrected raw samples (gzip)](evidence/corrected.json.gz), [summary](evidence/summary.json) and [semantic receipts](evidence/checks.json) include the source/pack hashes. Run `node summarize.mjs` to recompute the summary. Comparator packages and tooling are benchmark-only.

References: [React renderToStaticMarkup](https://react.dev/reference/react-dom/server/renderToStaticMarkup), [Preact SSR](https://preactjs.com/guide/v11/server-side-rendering/), [Hono JSX](https://hono.dev/docs/guides/jsx), [Kita safe attribute](https://html.kitajs.org/guide/xss/safe-attribute), [Kita attribute serialization](https://html.kitajs.org/guide/jsx/compilation-and-rendering). Streaming and async APIs have materially different completion and backpressure contracts; this study does not claim a winner for those, real network latency, memory allocation per request, other runtimes or production hosting.
