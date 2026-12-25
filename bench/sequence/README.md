# Ordered async generators

**Decision:** add the opt-in renderSequence helper in 0.5.0, not implicit generator handling in renderToStream. An installed 0.4.0 accepts a generator root in its broad type and serializes it as `[object AsyncGenerator]`. The new helper is explicit and uses child escaping, opening one cooperative iterator only on demand. Native `ReadableStream.from` is absent in actual Node 18.20.8 (added in Node 20.6). On tested Node 24.24.0, an iterator whose next rejected was not returned by native from (0 calls); renderSequence returned the acquired iterator once. See [Node Web Streams](https://nodejs.org/api/webstreams.html#readablestreamfromiterable) and the [Streams Standard](https://streams.spec.whatwg.org/).

The actual cooperative report can use a small generator (see [report.mjs](report.mjs)) instead of the existing custom 70-line Web Stream. The old packaged report stays unchanged: a custom cursor's return may directly release a pending read, unlike a wrapping async generator whose return can wait behind next. Its immediate close on the tail is also distinct from standard iterator exhaustion. The new API is not a promise to cancel arbitrary work or an automatic document parser.

## Frozen test protocol and results

No runtime change if the new path fails byte/semantic checks, acquired iterator lifetime, source demand or consistent 15% median wall-time regression gate. The existing default renderer is unchanged. Compare actual installed 0.4.0 baseline and the candidate (runtime source finalized before the version bump) with the same 50,000-row cooperative report, immediate hash sink and a 10 ms pause every 10,000 chunks. Two seven-pair confirmations per sink, initial order reversed, plus seven-pair independent-copy A/A, separate warmed processes, no concurrent work. Each run verifies 50,002 chunks, exact bytes/digest, cursor stats and no progress while paused. Process RSS and sampled heap are diagnostic, not a memory bound. An earlier full run passed but its raw scratch was lost during a cloud reset; this unchanged reconstruction repeats the complete protocol, not a selected favorable subset.

Actual Node 24.24.0 Linux x64 AMD EPYC 9V74, shared host. Median elapsed ms and median paired percent change (positive means slower):

| Sink | Round | Manual | Sequence | Paired change |
| --- | --- | ---: | ---: | ---: |
| Immediate | 1 | 149.27 | 171.34 | +9.39% |
| Immediate | 2 | 145.75 | 165.47 | +11.14% |
| Paused | 1 | 200.54 | 216.44 | +7.64% |
| Paused | 2 | 204.49 | 214.31 | +4.12% |
| Immediate | Duplicate A/A | 148.12 | 156.38 | +3.88% |
| Paused | Duplicate A/A | 205.21 | 195.13 | -2.10% |

The candidate is modestly slower here, not faster; individual immediate pairs ranged from −1.3% to +35.7%. Both confirmations are below the 15% median gate. Candidate sample peak heap up to 13.17 MB and whole-process peak RSS up to 57,924 KiB. Every large output was 5,037,842 bytes, SHA256 `d7bf048d4a5c347d7d8e8358a0b58b5f5a033efee8111e0b98972c21a851124e`. These numbers include byte hashing and sink waits; they do not describe production HTTP throughput, arbitrary fragment sizes or other hosts.

[Raw timing evidence](evidence/benchmark.json.gz) and [verification](evidence/verify.json) record each pair and actual output receipts. The latter checks 0, 1, 4 and 50,000 rows against the old installed report, parsed table semantics and escaped malicious text, direct paused reader cancellation, real HTTP HEAD/503/200/500/fatal partial without completion footer, cooperative client disconnect, and a real sandboxed Chrome 156.0.8078.4 under script-src none with JavaScript disabled: header rendered while zero rows were held, then all four expected rows and the completion note. Native iteration next rejection control is from actual Node24.

## Reproduce

Make separate installed package consumers from the baseline `c497bb605a121f18dbd1a8cffca3d65264796d1c`, the exact 0.5.0 revision `131a22c19f3828fbe5dae29d520d2b46451bc8c1` and a separate installed copy of baseline. Pack each checkout with `npm pack --ignore-scripts` and install each exact tarball in its own empty ESM project. Baseline tarball SHA256 `ed8117deb263c2f509e8567736cf2992d015d3438b6b43e278f95fc9aa42cae6`; measured candidate tarball (before 0.5.0 metadata/docs) SHA256 `a75e5fe5fe6884ccd9ddd63b4028900e7e835964a44587d130d8c36be151ca54`. The new runtime source is the same in the final 0.5.0 package (SHA256 `797daa2e6ba7cbee917c5217b62e8acec3ceb48364dba16fa48fc2eba6428814`). [Eight existing buffered/progressive/cancellation output receipts](evidence/default-parity.json) match the baseline byte for byte. Pack paths 53 → 54, new sequence.js only; the remaining changes are declared export/type, version and documentation. The actual final package reproduced the browser/HTTP receipt exactly. Then:

```sh
node bench/sequence/run.mjs /absolute/baseline /absolute/candidate /absolute/duplicate
node bench/sequence/verify.mjs /absolute/baseline /absolute/candidate /absolute/tools /absolute/chrome-headless-shell
```

Install only development tooling in the separate tools directory: `npm install --ignore-scripts parse5@8.0.0 playwright@1.64.1`. See [verified official Chrome setup](https://github.com/sathvikc/lume-docs/tree/4f3298e9fe507486d8da382b5fa39c81ab1e68fb/examples/external-docs/rtl-versions). No new runtime dependencies. Core tests passed on actual Node18.20.8 and24.24.0; the browser check is a local Node HTTP response, not proof of running on every browser/runtime.

The 0.5.0 measurements above are historical; see [0.5.1 iterator protocol correction](edge-cases.md) for the independent-review follow-up.
