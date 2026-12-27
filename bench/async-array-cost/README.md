# Async-array dispatch cost: keep 0.9.3

**Decision: reject the isolated optimization.** The safety fix in [async-array-cycle](../async-array-cycle/README.md) remains unchanged. Removing one internal closure allocation per tracked child list did not meet the [frozen performance gate](PROTOCOL.md). There is no package, version, dependency or public API change.

## Profile before changing anything

The installed 0.9.3 report contains 108 rows including repeated subtotal arrays and escaped text. Both grouped versions (promises expose array groups) and static versions produce the same 4,884-byte HTML. Run 15,000 full renders per case, with V8 CPU profiles at 500µs. The report is simulated asynchronous data, not a database or network test.

| Self-samples, grouped report | Node 18 (3,566 total) | Node 24 (3,391 total) |
| --- | ---: | ---: |
| resolvedArrayPath | 31 (0.9%) | 33 (1.0%) |
| formatResolvedChild | 65 (1.8%) | 50 (1.5%) |
| formatChild | 227 (6.4%) | 259 (7.6%) |
| renderList | 144 (4.0%) | 117 (3.5%) |
| GC | 188 (5.3%) | 186 (5.5%) |

Static profiles have no samples attributed directly to resolvedArrayPath or formatResolvedChild. The identity check itself is not a large sampled hotspot; V8 inlining, indirect allocation costs and GC mean these are not exclusive per-operation costs. The broader dispatch path is a possible leverage point, so test one [small patch](candidate.patch): pass the existing weak path directly through the private child-list loop and join helper instead of wrapping each tracked list in a closure. Keep the root callback contract, weak ancestor membership and cleanup logic unchanged.

## Whole renders, not a microbenchmark

Use separately installed A/A copies, A/B and reversed B/A. Six seeded balanced randomized pairs per workload, per process, on each host. A/A measures the second identical install relative to the first. B/A numbers below are normalized to candidate relative to baseline. Negative percentages mean less time. Compare medians of elapsed and process user+system CPU time, not throughput percentages. GC is requested before each batch, outside the timer; natural GC inside the batch is counted. Linux x64 shared host, no exclusive core or CPU affinity.

| Workload | Node18 A/A | Node18 A/B | Node18 B/A | Node24 A/A | Node24 A/B | Node24 B/A |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Actual inventory | -4.3 / -3.4 | -9.4 / -3.5 | +1.8 / +1.0 | +3.9 / -7.9 | +2.6 / -3.4 | -0.5 / +15.2 |
| Static report | +5.6 / +8.1 | +3.4 / +15.9 | +1.2 / +17.0 | -0.7 / -3.9 | -2.2 / +9.7 | +2.2 / +9.5 |
| Grouped report | -3.6 / -7.4 | -1.6 / +0.5 | +3.8 / +0.2 | -13.0 / -13.4 | -0.9 / -8.2 | -8.3 / -0.7 |
| Ordered 50k | +0.2 / -2.5 | -1.0 / -4.0 | -0.8 / -0.5 | +16.5 / +20.9 | +0.6 / -2.4 | +1.5 / +1.1 |
| Buffered 50k | -3.3 / -3.3 | +6.0 / +3.1 | -7.5 / -5.5 | -13.5 / -10.1 | +3.3 / +2.5 | +1.1 / +1.9 |
| Progressive grouped | +1.8 / +6.2 | +1.3 / +3.9 | -3.1 / +2.4 | +4.4 / +0.2 | -7.5 / -11.8 | -2.0 / +6.1 |

All cells are wall / CPU percentage change. The target grouped workload does not reach the required 10% reduction in both metrics and orientations on either host. The Node18 static CPU result also moves consistently in the wrong direction (+15.9%/+17.0%). A/A itself varies substantially (e.g. Node24 grouped -13.0%/-13.4%), so the smaller changes cannot support a speed claim.

Raw samples retain heap before/after, current RSS and the process RSS high-water mark; the latter is shared over both variants and previous workloads. Node18 grouped median end heap changes about 19.3→18.3 MiB A/B and 19.4→18.2 MiB B/A, while inventory changes about 11.0→23.4 MiB and 11.0→23.2 MiB. This is end-of-batch heap, not retained heap or peak-per-variant measurement; natural GC timing can affect it. No memory saving claim.

Exact digests across all six comparisons and workloads, including 5,037,842-byte historical ordered and buffered report with one release and 50,002 ordered chunks; 6,673 bytes per inventory five-GET operation. Ordered cancellation preserves the single pending read and one release/abort. Both installed archives replay all four actual [HTTP cycle scenarios](../async-array-cycle/README.md) on both hosts, exact same previous receipt: isolated TypeError, independent response completion, late native rejection observed, once-return and committed progressive truncation. Both hosts' candidate 217/217 strict core tests pass. Additional foreign-realm shared/cyclic arrays, skipped lazy thenables, and public renderArray callback argument counts match; both archives' optional V8 weak cancellation probe finds neither root nor child array retained. [Correctness receipts](correctness.json) capture these results. The rejected patch is not installed by default and makes no product change. Both actual site mounts also pass the pinned Docs0.44.0 check/build and HTTP audit (each 17 HTML files, 775 local links/assets, 357 fragments, 34 GET/HEAD byte checks and 404).

## Repeat

Baseline exact 1d0d3c8f921254ee1ff7adc8c89987f166b504bf, archive 78,670 B SHA-256 b3e374d57a6d5ab6f003e8c80cbc46f2395265bf38976cdd8e8f6f7fa7db7cf4. Apply candidate.patch to a separate baseline checkout and pack it (experimental same-version archive 78,671 B SHA-256 f31f41ac4524e0b1b82f816af5ebe3f2016fec401f1d3e9f7b09b11bf95d66ab). Install each tarball separately; install A twice. Use Node18.20.8 and24.24.0.

```sh
# For each host, supply the installed entry, creating a separate profile directory.
node --cpu-prof --cpu-prof-interval=500 --cpu-prof-dir=/tmp/profiles \
  --cpu-prof-name=24-grouped.cpuprofile bench/async-array-cost/profile.mjs \
  /path/to/a/node_modules/lume-ssr/src/index.js grouped 15000 > /tmp/profiles/24-grouped.json
# Repeat with static and 18; group the sampled locations.
python3 bench/async-array-cost/summarize-profile.py /tmp/profiles/*.cpuprofile
node --expose-gc bench/async-array-cost/compare.mjs /path/to/a /path/to/aa AA
node --expose-gc bench/async-array-cost/compare.mjs /path/to/a /path/to/b AB
node --expose-gc bench/async-array-cost/compare.mjs /path/to/b /path/to/a BA
node --unhandled-rejections=strict bench/async-array-cost/correctness.mjs /path/to/b/node_modules/lume-ssr/src/index.js
node --expose-gc bench/async-array-cycle/retention.mjs /path/to/b/node_modules/lume-ssr/src/index.js
```

The [profile aggregation](profile-summary.json) records function/line samples and exact report digest. Full timed raw samples: [18 A/A](cost-18-AA.json), [18 A/B](cost-18-AB.json), [18 B/A](cost-18-BA.json), [24 A/A](cost-24-AA.json), [24 A/B](cost-24-AB.json), [24 B/A](cost-24-BA.json). See the earlier cycle proof for replaying the typed HTTP fixture. No new browser test or production performance claim.
