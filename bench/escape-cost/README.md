# Escaping long text

A text node that contains one HTML entity currently forces the entire string through a JavaScript code-unit scan. Long article or report text with a few entities is a useful case to improve. This is not a change to trust boundaries: text children and attributes escape the same five characters, and root trusted HTML and SafeString behavior are unchanged.

## Decision

Keep the existing scan for short strings and clustered entities. The 0.3.5 candidate searches native regex spans only for strings of at least 256 code units that actually need escaping. If eight escaped characters occur in a 64-code-unit group, it switches the remainder to the original dense scan. The clean-string fast path is unchanged. This adds a length check and can add overhead to ordinary small inputs. Do not promise a speedup for every page.

To identify the hotspot, the exact baseline rendered the sparse article 2,400 times with UTF-8 output length consumed. A diagnostic profile with V8 inlining disabled attributed 547/869 sampled ticks to escapeHtml; the normal inlined profile attributed most ticks to h. Neither profile is an end-to-end performance measurement. A direct native replacement attempted in discovery sped up sparse text but roughly halved dense throughput; it was rejected.

## Measured results

Baseline tar SHA256 `fbe9c7f78412fe069f741fa72ff9e47ce9592df968dce1d1c33e855e999fd43a` from exact source `520fd038a832edf12e9d2a15a48a788da069a247` (0.3.4). Experimental candidate tar SHA256 `1f053c0aa6f4e4e8d01d06cf737370fda636f627e2195b87ebb98071965b489a`; runtime tree was frozen before final confirmation (local Git tree `3c480cf935952df651aa3f186b2b0e7da9ed7566`). Only the release metadata, tests, docs and evidence change after this experiment; the runtime implementation is identical.

Node v24.24.0, Linux x64, AMD EPYC 9V74, shared cloud host, CPU affinity 2, npm 11.21.3. Each process ran seven paired alternating batches, warming each batch with one-third of its operation count (8× the base counts in the script). Byte length and exact string equality checked before timing; byte length consumed in every measured iteration. Timings are median milliseconds per page (or HTML response body) and include UTF-8 byte-length conversion, not actual network transport. The second fresh set varies Unicode lengths and dense-cluster location. Real example means the existing installed inventory handler with a fixed fictional query, not a production server.

| Workload | First baseline → candidate (ms) | Second baseline → candidate (ms) |
| --- | ---: | ---: |
| Short table | 0.1046 → 0.1074 | 0.0961 → 0.0992 |
| Long clean page | 0.0771 → 0.0788 | 0.0760 → 0.0739 |
| Sparse long page | 0.3886 → 0.0962 | 0.3413 → 0.0930 |
| Dense escapes | 0.0694 → 0.0774 | 0.0659 → 0.0705 |
| Varied lengths | 0.2705 → 0.0661 | 0.2543 → 0.0606 |
| Nested fragments | 0.1201 → 0.1185 | 0.1135 → 0.1233 |
| Async rows | 0.1216 → 0.1142 | 0.0919 → 0.1025 |
| Actual inventory | 0.0510 → 0.0547 | 0.0354 → 0.0396 |
| Progressive response | 0.0416 → 0.0521 | 0.0400 → 0.0332 |
| Fresh Unicode sparse | 0.7057 → 0.3480 | 0.6798 → 0.3422 |
| Fresh late dense | 0.3153 → 0.2418 | 0.2909 → 0.2509 |
| Fresh early dense | 0.2241 → 0.2521 | 0.2271 → 0.2353 |

Sparse long pages take 73–75% less time, and fresh Unicode sparse pages 49–51% less. The dense workload took 7–12% more time and the installed inventory example 7–12% more. The short table took about 3% more. The progressive response changed direction between processes; this is not evidence of a stable improvement or regression. The baseline-vs-itself control `aa.json` varied by up to approximately 18%, especially on short responses. Treat the small changes as observations, not proof that performance is unchanged. The preregistered gate in [PROTOCOL.md](PROTOCOL.md) passed: both sparse targets exceed the 20% time reduction and no other workload exceeds 15% slowdown in both independent processes.

A separate existing 100-row benchmark used the installed baseline and candidate source in ten alternating batches of 4,000 pages: 6,801 → 6,531 pages/s median (4% lower throughput). See [existing-table.txt](existing-table.txt). The locked five-renderer comparison passed its equivalent normalized HTML checks: Preact 6,545, Lume 5,658, Kita 5,059, React 4,524, Hono 2,948 pages/s in one process (see [competitors.txt](competitors.txt); versions Preact 10.29.2/render-to-string 6.7.0, Kita 4.2.13, React 18.3.1, Hono 4.12.25). The existing benchmark enables safe escaping in Kita and normalizes entity spellings for equivalence. Its workload is different from the sparse long-text test; no claim that Lume is fastest or faster than these alternatives.

## Reproduce

Use a clean checkout, create two independent consumers, and install the local tarballs. No registry release or extra dependency is required for the primary trial. For example, from the 0.3.5 checkout:

```sh
work="$(mktemp -d)"
git worktree add --detach "$work/old" 520fd038a832edf12e9d2a15a48a788da069a247
mkdir "$work/base" "$work/candidate"
npm pack "$work/old" --ignore-scripts --pack-destination "$work/base"
npm pack --ignore-scripts --pack-destination "$work/candidate"
npm install --prefix "$work/base" --ignore-scripts --no-audit "$work/base/lume-ssr-0.3.4.tgz"
npm install --prefix "$work/candidate" --ignore-scripts --no-audit "$work/candidate/lume-ssr-0.3.5.tgz"
# Linux affinity here is optional; select a permitted CPU on your own machine.
taskset -c 2 node bench/escape-cost/workloads.mjs "$work/base" "$work/base" --confirm
taskset -c 2 node bench/escape-cost/workloads.mjs "$work/base" "$work/candidate" --confirm
taskset -c 2 node bench/escape-cost/workloads.mjs "$work/base" "$work/candidate" --confirm
```

The exact raw samples and output SHA256 receipts are in [confirm1.json](confirm1.json), [confirm2.json](confirm2.json), and [aa.json](aa.json). All twelve outputs were byte-identical for both candidate comparisons. [profile-summary.json](profile-summary.json) is the diagnostic baseline profile only. Run the ordinary tests and installed consumer verifier separately; never weaken escaping to improve the benchmark.

## Correctness and limits

The independent escaping tests compare against chained replacement of the five characters across every UTF-16 code unit, selected boundary lengths, 200 seeded mixed-density strings and repeated calls. Text, quoted attribute and style output are checked separately. All 170 tests passed on Node 24.24.0. No claims about production latency, memory bounds, hosted or browser behavior, other runtime speed, or universal speedup.
