# Progressive guard cost

**Decision: keep 0.3.7 unchanged.** The earlier progressive slowdown was not stable across repeated and reversed comparisons. Neither of two small tuning attempts earned a runtime change.

## Reproduce

Pack the exact pre-guard and current revisions in separate checkouts, then install each tarball in a separate empty consumer (no other dependencies). Install the current tarball a second time for the independent-copy control. Node 24.24.0 was used here.

```sh
node --expose-gc bench/guard-cost/compare.mjs /path/to/pre/node_modules/lume-ssr/src/index.js /path/to/current/node_modules/lume-ssr/src/index.js
# Same-module A/A: use the same current path twice.
# Duplicate-module A/A: use the two separately installed current paths.
ROUNDS=12 node --expose-gc bench/guard-cost/compare.mjs /path/to/pre/node_modules/lume-ssr/src/index.js /path/to/current/node_modules/lume-ssr/src/index.js progressive-first
```

The pre-guard revision is `9aa624f7ffe356b6187e3ee271bd253557da3b07` (0.3.6), and the guard revision is `e85fe1cd968cf9dfbeed29076dbbada007adf486` (0.3.7). [Raw paired results](results.json) include the fixed script and tarball SHA-256 digests, every sample and output digest. The eight fixed workloads were written before the tuning attempts. They cover a small buffered form, dense escaping, 100-row responses with and without a boundary, joined promises and a consumer that cancels or aborts after its shell. Each pair must match complete output bytes; cancellation also checks completion or abort identity.

Warm both versions, alternate measurement order, and request GC outside each timed batch. Report throughput by elapsed time and by total process CPU time (including GC during the batch). A/A detects variation even when the code is identical. These are short, shared-host Node measurements, not a production latency or allocation benchmark.

## Results

Percent change in median throughput (positive is faster). Initial comparisons each use six alternating pairs.

| Workload | 0.3.6 → 0.3.7 wall | CPU | Same-module A/A wall | Duplicate A/A wall |
| --- | ---: | ---: | ---: | ---: |
| Small buffered form | -10.9% | -7.9% | -0.4% | +39.4% |
| Dense escaping | -0.4% | -4.4% | -2.0% | +4.8% |
| Progressive, no boundary | +7.0% | +2.1% | -2.5% | +9.4% |
| Progressive, boundary first | +3.0% | +4.1% | +2.1% | -3.5% |
| Progressive, boundary last | -12.4% | -7.4% | -2.3% | -0.1% |
| Joined promises | -4.4% | -21.1% | -0.9% | -4.1% |
| Cancel after shell | -6.6% | -9.4% | +5.2% | -11.1% |
| Abort after shell | +1.7% | -7.1% | +25.9% | -3.6% |

In the 12-pair boundary-first repeat, 0.3.7 was 4.5% faster in wall throughput; with module order reversed it was 14.6% slower. The no-boundary repeat was +1.0%, reversed +9.2%; joined promises were -4.2%, reversed +13.5%. The previous measured penalty remains a valid observation, but neither its size nor its direction is stable enough to attribute to the guard from this experiment.

### Profiling and rejected changes

Collect V8 samples separately from timing (no explicit GC, 16 pairs, use each package's entry path twice):

```sh
ROUNDS=16 node --cpu-prof --cpu-prof-interval=500 --cpu-prof-name=guard.cpuprofile bench/guard-cost/compare.mjs /path/to/current/node_modules/lume-ssr/src/index.js /path/to/current/node_modules/lume-ssr/src/index.js progressive-first
```

The pre/current profiles had 5,337/5,091 total samples and 2,356/2,269 renderer self-samples. The biggest renderer attribution was h() (1,371/1,394), followed by activating markers (363/383). No separate guard hotspot appeared; V8 inlining makes it impossible to infer that the guard costs zero. These samples are not allocation measurements.

Two installed prototypes had identical workload outputs:

- Skip the marker regex for short async-resolved content in checkedElement. The intended joined-promise workload instead measured 4.0% lower wall and 14.5% lower CPU throughput. Rejected.
- Use one lowercased Set lookup in isSelfClosing rather than two. An apparent first-run boundary-first gain of 13.5% wall/27.5% CPU shrank to +1.0%/+1.9% in the 12-pair repeat; reversing order gave -4.6%/-6.0%. Joined promises were slower in both confirmations. Rejected.

Keep the narrow guard and its existing short-content fast path. Do not trade a deterministic parser correctness failure for an unverified speed gain. The sample set is too noisy for a general claim either way. No runtime or version change; Bun and Deno were not available in this workspace.
