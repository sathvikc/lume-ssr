# Actual inventory and 50,000-row report profiling

**Decision: keep 0.8.0 unchanged.** A small scalar fast-path candidate did not meet the predeclared whole-render gate. The first Node24 trial appeared to improve inventory and paused streaming, but the effect vanished in an independent reverse-order run; Node18 did not reproduce it. No runtime, public API, dependency or version change.

## Where time goes

Profile the exact approved 0.8.0 installed package, not a modified version. Three ordinary V8 CPU profiles (500µs interval) ran 5,000 batches of the installed inventory handler's five GET paths and twelve each of the installed report's buffered and ordered 50,000-row workloads. The actual app renders include form values and escaped hostile query/row text. The report uses the actual Row, shell, tail, cursor fixture and bufferedReport; the ordered mode composes them with the public renderSequence before/render/after API. The fixture's reads simulate I/O (no database or actual network). The output sink counts UTF-8 bytes and hashes complete results. Profiling is separate from timing.

| Workload | Self-samples of note |
| --- | --- |
| Ordered report (4,936 samples) | Native encode 16.1%, encodeUtf8String 4.0%, sequence pull 11.3%, h 9.1%, escapeHtml 5.3%, escapeDense 2.7%, GC 6.8% |
| Buffered report (6,775) | GC 31.4%, Row 10.0%, h 8.0%, bufferedReport 6.0%, escapeHtml 5.8%, escapeDense 2.1% |
| Inventory (3,153) | h 10.2%, GC 6.3%, Fetch/encoding and hash consumed significant samples; no single large independent renderer hotspot |

See [profile summary](profile-summary.json) for sampled function/source attribution. V8 inlining, host functions and hashing make this neither a per-function cost nor an allocation profile. Large buffered reports retain markup by design; the [previous report study](../ordered-report/README.md) already compares buffering and demand-driven alternatives. Native UTF-8 encoding is material in the ordered path, but reusing a mutable output buffer can corrupt chunks retained by readers. Pull/await and cooperative cancellation cannot be discarded merely to reduce sampled work. Do not modify those contracts.

## One candidate, no broad search

Test checking common primitive children earlier, and skipping SafeString instance checks on primitive strings inside escapeHtml. This does not change the escaping implementation, tag/attribute checks, trusted object path, async code or stream encoding. See [the isolated patch](scalar-candidate.patch). V8 may already optimize the original checks. The [frozen gate](PROTOCOL.md) requires 15% wall and CPU reduction for a whole realistic workload across both independent comparisons and hosts, beyond A/A variation, without reproducible regression. The gate failed on Node24 reversal, and the Node18 A/B below is additional cross-version evidence; no further Node18 reversal was justified for a rejected candidate.

Six alternating pairs per workload in each fresh process; one inventory operation is five actual Request/Response pairs (500 operations per timed batch); report and buffered batches are two actual 50k reports, paused one report (five 5ms pauses). Each exact digest/byte comparison is included, as is renderer demand and cancellation. GC requested before each timed batch. Measurements use Node18.20.8 and24.24.0 on a shared host, no affinity, no exclusive cores. CPU is total process user+system time including background GC; elapsed includes those pauses. A/A means two fresh independent installs of the same release. A/B and B/A swap which module loads first and which variant is first in the alternating cycle. Negative percentages mean less time; each cell is the change in median wall / CPU (candidate relative to original, or second identical install relative to first for A/A).

| Workload | Node24 A/A | Node24 A/B | Node24 reverse B/A | Node18 A/A | Node18 A/B |
| --- | ---: | ---: | ---: | ---: | ---: |
| Inventory | -3.6% / -17.3% | -16.0% / -18.7% | -0.1% / +9.6% | +0.1% / -1.0% | -10.1% / -9.1% |
| Ordered | -6.2% / -7.8% | -6.2% / -3.8% | +3.9% / +7.5% | -8.6% / -10.2% | +4.9% / +5.0% |
| Buffered | +16.0% / +8.1% | -7.6% / -6.4% | +0.9% / -1.8% | -3.6% / -1.9% | +3.3% / +7.3% |
| Paused | +0.9% / -5.3% | -17.4% / -18.1% | -2.0% / +0.3% | -0.4% / -0.5% | +13.7% / +7.6% |

Raw [24 A/A](ssr-profile-aa24.json), [24 A/B](ssr-profile-ab24.json), [24 reverse](ssr-profile-ba24.json), [18 A/A](ssr-profile-aa18.json), [18 A/B](ssr-profile-ab18.json). The 24 A/B inventory median was 310.5→260.7ms/500 operations; reversal 293.5→293.1ms. Ordered reports 623.9→585.4ms/two reports, then 484.6→503.6ms. The range across processes and A/A controls limits attribution. Median end-of-batch heap in Node24 A/B was 13.1→13.0 MiB inventory, 54.4→54.5 ordered, 142.3→142.3 buffered, 9.4→9.4 paused. Process RSS high-water mark includes earlier measurements from both variants; no candidate-specific peak comparison or memory saving claim. No production latency, network backpressure, throughput, cross-runtime speed or isolated allocation claim.

Every five-page inventory batch is 6,673 bytes with exact digest in all receipts; every 50k report is 5,037,842 bytes with the established historical SHA-256 d7bf048d4a5c347d7d8e8358a0b58b5f5a033efee8111e0b98972c21a851124e; streaming has 50,002 chunks, shell before acquisition, paused reader unchanged requested counts, one release and no abort on completion. Separate delayed cancellation verifies one pending source read, one release/abort and done pending read on both installs. Both baseline and isolated prototype pass all206 strict tests on both Node versions. No change is shipping, so no new browser or network wire behavior claim.

## Replay

Pack the exact baseline commit b94009949937201f5140b0eb110042f7ffd2b7d1 twice into isolated installed consumers, and apply the patch in a separate checkout before packing the candidate. Baseline SHA-256 4d00ba9b4737983985febc8826357e9ca31f93b5868d53ad674337820e9923b4; experimental candidate SHA-256 beba80cc2d4f4cc90e98c20e4c37a0fcc2e84ea2bd260546f8ce7a6779f72a57. The final research-only package is byte-identical to the baseline. No special tools beyond Node and npm.

```sh
node --cpu-prof --cpu-prof-interval=500 bench/render-profile/workloads.mjs profile /path/to/base inventory 5000
node --cpu-prof --cpu-prof-interval=500 bench/render-profile/workloads.mjs profile /path/to/base report 12
node --cpu-prof --cpu-prof-interval=500 bench/render-profile/workloads.mjs profile /path/to/base buffered 12
node --expose-gc bench/render-profile/compare.mjs /path/to/base /path/to/another-base
node --expose-gc bench/render-profile/compare.mjs /path/to/base /path/to/candidate
node --expose-gc bench/render-profile/compare.mjs /path/to/candidate /path/to/base
```

Arguments are absolute consumer directories containing node_modules/lume-ssr, not source paths. A/A and A/B receipts on Node18 used the same commands except the Node18 executable. Repeat independently and do not treat a single favorable measurement as a win.
