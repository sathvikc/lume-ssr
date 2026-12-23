# Comparative direct-renderer proof

## Reproduce

Fetch the exact [Lume-SSR alpha.9 source](https://github.com/sathvikc/lume-ssr/tree/ada362bd1fa54a833d03319b54811627f8b2d1e7). From that checkout, run `npm pack --pack-destination /path/to/this-directory`; the local package is `lume-ssr-0.1.0-alpha.9.tgz`. The observed 40,338-byte tarball SHA-256 was `937d692a3dc38c248bb3fc3407fad04812d49950b9faf6a41237f051cc5932fd` before and after restoration. This pack is deliberately not checked into the research branch.

Use a temporary copy of this directory with Node 24.24.0 and npm 11.21.3 for the restored setup. The lockfile checks the tarball integrity. The historical [alpha.9 record](../../../../design/EVOLUTION.md#alpha9-decision) used npm 11.19.1 and recorded 40,334 bytes, so a different pack size alone does not establish changed source. Keep any regenerated lock and tarball separate and compare the [pinned file hashes](../cart/source-blob-verification.json) before comparing results.

```sh
npm ci --ignore-scripts --no-audit --no-fund
NODE_ENV=production node bench.mjs > my-bench.json
NODE_ENV=production node dynamic-attrs.mjs > my-dynamic-attrs.json
node footprint.mjs > my-footprint.json
```

Manifest and lock pin direct stable packages at the versions measured: Kita 5.0.3; Hono 5.0.5; jsx-async-runtime (JAR) 4.0.1; Preact 11.3.0 and SSR 6.8.4; React/React DOM 19.3.1; esbuild 0.28.2. No browser tooling is needed.

## Provenance and limits

Original scratch files were lost in a cloud-computer reset after measured outcomes had been recorded. [prior-rerun.json](prior-rerun.json) preserves the actual captured original independent rerun, recovered intact. The scripts were reconstructed from previously recorded source (equivalent comments/string literal), and the lockfile was freshly generated with the same renderer versions; unrelated browser dependencies were dropped. Original first-run raw samples and original dynamic/footprint raw files could not be recovered. Do not synthesize them from medians. The new JSONs below are a single actual verification run of each reconstructed script, December 23, 2026. Same visible Node 24.24.0, V8 13.6.233.17-node.66, Xeon Platinum 8573C, Linux kernel 6.18.64, x64 on replacement shared cloud hardware without CPU isolation. Absolute rates varied from the earlier run; don't infer a change in library performance or claim differences on dedicated hardware.

## Direct rendering

[New raw baseline measurements](fresh-bench.json) include all samples, medians/CV and three subprocess memory measurements. The harness calls each automatic JSX runtime directly in production mode. It checks a 46-byte paragraph, a 2,999-byte 100-row list and a 57-byte buffered direct async result. Each implementation's exact output was asserted before timing. Two warmups per renderer/workload plus 12 rotated/interleaved repetitions at 150,000/1,800/25,000 iterations. Timed loops consume the final character, which can force string flattening. Each sample is rounded to whole ops/s before computing the median and population CV. The loop includes element creation and rendering. It excludes imports, HTTP, I/O, transforms, timers and streaming. Kita uses safe:true for text. Preact's direct async fixture returned an unmatched empty div and React static is not equivalent to an async renderer; omit those cells, not evidence of lack of async or Suspense in those ecosystems.

| Renderer | Text ops/s (CV) | List ops/s (CV) | Async ops/s (CV) |
| --- | ---: | ---: | ---: |
| Lume | 1,243,492 (2.8%) | 15,264 (2.1%) | 419,135 (5.5%) |
| Kita | 2,081,257 (3.1%) | 33,536 (5.3%) | 1,083,866 (9%) |
| JAR | 1,395,837 (2.3%) | 17,930 (3.2%) | 616,302 (5.1%) |
| Hono | 790,654 (1.4%) | 15,823 (10.5%) | 283,890 (6.6%) |
| Preact | 1,184,819 (3%) | 20,298 (5.5%) | Not comparable |
| React | 266,882 (1.7%) | 16,380 (3.7%) | Not comparable |

Kita remained fastest on these cases. Lume was close to Hono on list and faster on this direct async workload. Lume's 15.3k list ops/s and 419k async ops/s were below the previous run's 20.2k and 555k on a different shared host; all comparisons are localized to each run. CV is coefficient of variation, not confidence interval. Memory samples include Node/module load, not a measure of application capacity.

## Dynamic attribute and text

[New raw dynamic measurements](fresh-dynamic-attrs.json) use a 100-row list including a dynamic title attribute and child strings with quote/angle/ampersand and literal entity spellings. The narrow one-pass decoder and exact tag shape validate only this specific fixture's equivalent logical values. Kita uses explicit escapeHtml(title) and safe:true children inside timed path. Three warmups, 12 rotated rounds at 1,200 renders each. Output size differs because of entity spelling. This is not a browser parser or general security test.

| Renderer | Median ops/s | CV | Output bytes |
| --- | ---: | ---: | ---: |
| Lume | 4,611 | 19.9% | 18,789 |
| Kita | 6,037 | 18.8% | 17,389 |
| JAR | 5,430 | 17.4% | 18,389 |
| Hono | 4,638 | 19.9% | 18,389 |
| Preact | 5,715 | 22.3% | 16,189 |
| React | 4,528 | 18.3% | 18,789 |

Rates fall across all six renderers around rounds 4–5 in this run. Rotation balances starting positions but does not eliminate this shift. CV ~17–22% makes small differences unsuitable for ranking. This punctuation-heavy case does not predict real app latency.

## Entry-specific package footprint

[New raw footprint measurements](fresh-footprint.json) record each installed package separately (plus dependency manifests) and an esbuild minified production CJS server bundle for the same exported one-paragraph function, Node24 target.

| Renderer | Raw bytes | gzip | Brotli |
| --- | ---: | ---: | ---: |
| Lume | 5,170 | 2,212 | 2,007 |
| Kita | 7,586 | 2,835 | 2,551 |
| JAR | 5,450 | 2,263 | 2,055 |
| Hono | 12,803 | 5,560 | 5,037 |
| Preact | 20,382 | 8,523 | 7,790 |
| React | 234,801 | 70,393 | 39,858 |

Fresh sizes exactly match the pre-reset measurements, including Lume's zero runtime/peer dependencies. The build measures emitted bytes without executing the bundle. These are not browser payloads, installed package compression, whole app sizes, network latency, or a full framework comparison. The compact server-entry Lume result is a useful scope signal; it is not proof of a universal performance advantage.
