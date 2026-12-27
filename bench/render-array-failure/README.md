# Direct renderArray failure must not orphan a supplied render promise

An immutable data list may contain already-rendering row markup. A direct renderArray mapper can fail validation synchronously before consuming later native render promises. The installed 0.11.1 package propagates that primary failure correctly, but a later rejection of the supplied markup can escape even if the application's catch sends a complete error response. The existing renderToString root-array guard already observes these discarded native promises.

**Decision:** move the existing root-array failure observer to the shared renderArray traversal. A synchronous throw while traversing the list observes its supplied native promises, then rethrows the exact original error. Successful traversal adds no observer invocation or explicit promise allocation. Failure cleanup does not invoke later mappers, read unused getters or thenables, introduce global state, or cancel work. The existing async join behavior is unchanged. A callback that discards arbitrary application work successfully, object fields, or promises never supplied to the renderer remains application-owned. Exotic Proxy and Promise hooks remain outside the guarantee.

## Actual installed HTTP proof

The typed [view](view.ts) includes a previously started h(async component) result, a synchronous valid prefix, a failing mapper or getter, sparse entry and inert later accessor/thenable. Actual loopback HTTP worker sends an independent response's first bytes, catches the primary row error and completes a 500, then a controller releases the secondary rejection. It does not install a process-wide unhandled-rejection handler. The existing root-array path is a positive cleanup control; subpath case additionally rejects a foreign-realm native promise.

| Path | 0.11.1 worker | 0.11.2 worker |
| --- | --- | --- |
| renderArray mapper (root import) | exit 1, unrelated response truncated | exit 0, unrelated response complete |
| renderArray mapper (render subpath, foreign promise included) | exit 1, truncated | exit 0, complete |
| renderArray input getter before async result | exit 1, truncated | exit 0, complete |
| renderToString root array control | exit 0, complete | exit 0, complete |

The same four modes run on Node18.20.8 and24.24.0 with --unhandled-rejections=strict. Six baseline direct failures become zero; both earlier root controls still pass. Each candidate reports the exact original synchronous Error, complete 500, zero unused getter/lazy reads, and no invocation beyond the failing traversal. The independent response ends as first;last rather than truncated first;. Every valid sparse list renders exactly `<li>Tea &amp; coffee</li><li>&lt;data&gt;</li>`, synchronously and in order. The root and direct duplicated native Promise observation control counts one native observation per flat failed list; a successful callback ignoring opaque data does not inspect it. No arbitrary process safety or cancellation claim.

[Baseline Node18](baseline18.json), [baseline Node24](baseline24.json), [candidate Node18](candidate18.json), [candidate Node24](candidate24.json). [Actual typed fixture checks](typed.txt) pass all eight combinations of both packages, TS5.4.5/5.9.3 and NodeNext/Bundler. The actual HTTP worker uses the emitted TS5.9 NodeNext file.

The same installed fixture's [direct portable probe](portable.mjs), not an HTTP-server or process-isolation comparison on those hosts, ran on the earlier pinned Bun1.5.0 and Deno2.9.10 binaries (official npm artifact integrity hashes in [native-sequence](../../examples/native-sequence/README.md)). Both baseline processes exit1 on the secondary rejection and both candidate processes exit0. Bun also prints its settled marker in the baseline before exit1; the exit status matters. [Portable receipt](portable.json).

## Cost of ordinary valid rendering

Whole-render control: actual five-path installed inventory handler (6,673B), a complete 240-row report (23,629B) using direct renderArray, the same input via renderToString root array, and mixed synchronous/async mapper output. All output digests exact across each installed comparison. Six alternating seeded pairs per workload, 200 operations per timed batch, two independent old-package A/A installs and both A/B and reordered B/A processes. GC is requested outside each sample; wall and process CPU time include the byte/hash sink. Shared cloud host; some unrelated verification work overlapped later samples. Negative percentages mean lower time; B/A is normalized old→new.

| Workload | Node18 A/A | Node18 A/B | Node18 B/A | Node24 A/A | Node24 A/B | Node24 B/A |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Direct report | +1.0 / +3.7 | +2.2 / -1.3 | +3.0 / +3.4 | -1.5 / +1.4 | -7.6 / -10.1 | -4.8 / -3.2 |
| Root array report | -0.1 / -1.5 | -1.0 / +5.9 | -4.8 / -2.2 | +7.6 / +2.0 | +5.6 / +5.1 | +1.1 / +6.3 |
| Mixed report | -1.2 / +4.5 | +2.7 / +6.4 | +3.7 / -2.5 | -5.8 / -2.7 | -11.6 / -6.8 | +4.1 / +2.5 |
| Inventory | +1.9 / +5.4 | +5.0 / +10.5 | +0.6 / -0.7 | -8.5 / -2.4 | +23.3 / +6.1 | -11.1 / -5.3 |

Values are median wall / CPU percent change. The root-array Node24 CPU results suggest possible small valid-path overhead; the Node18 signs reverse and unrelated inventory wall times vary in opposite directions. No speed improvement or zero-cost claim. Correct failure handling is the reason for this change. The existing [standard comparator output](standard-comparison.txt) also passed its normalized markup checks, but is a single noisy run with different output encodings, not a renderer ranking.

Raw [18 A/A](cost-18-aa.json), [18 A/B](cost-18-ab.json), [18 B/A](cost-18-ba.json), [24 A/A](cost-24-aa.json), [24 A/B](cost-24-ab.json), [24 B/A](cost-24-ba.json).

## Reproduce

Pack exact baseline commit `41db7b5fb5c58501836fef3c700e255390c58f0d` and 0.11.2 separately, install each archive into its own temporary ESM consumer. Copy view.ts, worker.mjs, verify.mjs and portable.mjs into each consumer. Install pinned TypeScript and Node binaries separately; replace paths with the actual executables.

```sh
tsc --strict --module NodeNext --moduleResolution NodeNext --target ES2022 view.ts
node --unhandled-rejections=strict verify.mjs /path/to/node18 baseline
node --unhandled-rejections=strict verify.mjs /path/to/node24 baseline
# Repeat using candidate on the final installed consumer.
bun portable.mjs
deno run --no-config --node-modules-dir=manual portable.mjs
```

The baseline portable probes intentionally exit1. The baseline HTTP controller instead checks process exit and the partial independent response and exits0 itself. Run cost.mjs with `node --expose-gc` and two absolute consumer directories plus AA, AB or BA; reverse the directories for BA. Use a second independent baseline install for AA. Do not run unrelated work while measuring if comparing performance.

## Regression and package scope

All 228 strict tests pass on each Node18/24 host, both full installed package checks pass TS5.4.5 and5.9.3, all six exports, both resolvers and three JSX transforms. Historical Node24 HTTP/2 receipt exact, Node18 baseline/candidate exact to one another. Paused 50,000-row ordered report unchanged at 5,037,842B / 50,002 chunks, digest d7bf048d4a5c347d7d8e8358a0b58b5f5a033efee8111e0b98972c21a851124e and one release. Both actual pinned Lume Docs0.44.4 mounts pass 17 HTML files,785 local links/assets,367 fragments,34 GET/HEAD byte checks and404 each. This is server failure handling; no fresh browser test or changed success markup.

Actual npm11.21.3 archives for the exact fetched base and candidate: 80,814→81,016 compressed bytes (+202), 257,099→257,733 unpacked (+634), same 55 package paths. Only render.js, package.json, API guide and changelog differ; all declarations, other runtime files and dependencies unchanged. Repacked exact 0.11.1 branch base SHA-256 da632ecafc3dc59ba0404bdd2f6f62ba670ffdf451379efc5673c60989852dfe (this proof uses the freshly built archive, not the prior-host historical pack); 0.11.2 SHA-256 58fb08248603b0a6a7d0d0057711ad7f5648f0481a5e9f7ce330be90f59120c0. No new API, browser payload or dependency. No publication or deployment.
