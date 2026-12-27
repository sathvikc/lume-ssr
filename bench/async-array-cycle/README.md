# A cyclic async render should fail, not stall the server

An ordinary typed component can inadvertently return its containing list from an asynchronous row callback:

```ts
const rows: Child[] = [];
rows.push(Promise.resolve().then(() => rows));
```

This is legal JavaScript. [ECMAScript's Promise Resolve Functions](https://tc39.es/ecma262/2025/multipage/control-abstraction-objects.html#sec-promise-resolve-functions) reject direct promise self-resolution, but an ordinary array is a valid fulfillment value. It is not a finite render tree.

## What happened

The same typed view runs in an isolated, actual HTTP server with a second already-open request. The progressive case waits until the client receives the fallback shell before releasing the bad row. Strict unhandled-rejection mode is enabled.

| Path | 0.9.2 | 0.9.3 |
| --- | --- | --- |
| Buffered root | deadline | application 500 |
| Buffered JSX children | deadline | application 500 |
| Ordered response | deadline | application 500; cursor returned once |
| Progressive Suspense | shell then deadline | shell then failed incomplete 200; recovery callback once |

Across Node 18.20.8 and 24.24.0, all eight baseline workers were stopped by the external 200 ms test deadline (SIGKILL, not an observed spontaneous crash). Neither request finished and no render failure callback ran. All eight candidate workers reported the same TypeError, completed the independent response, observed a deliberately late native sibling rejection and exited cleanly. The ordered completion callback did not run. The app's committed progressive response could not change its status. A normal shared finite tree, including repeated frozen arrays and promises and 128 nested levels, rendered identical escaped bytes in every mode (279 root, 292 child/ordered, 753 progressive).

Track array identity only along each active asynchronous resolution path, not across sibling branches or requests. The first prototype strongly retained resolved child arrays while waiting for an externally held, never-settling promise; it also missed the frozen cost gate. The accepted refinement uses weak identity membership. The optional V8 cancellation probe with explicit GC found neither resolved root nor child array retained, matching baseline; it does not guarantee collection timing or total process memory.

This is not a general cycle detector, sandbox, timeout, depth limit or resource cap. Component code, arbitrary thenable assimilation, synchronous recursion and mutation of active render trees remain app-owned.

## Cost and verification

The [frozen protocol](PROTOCOL.md), [raw paired samples](cost.json), [first rejected prototype](initial-runtime.patch), [its paired samples](initial-cost.json) and [retention observations](retention.json) are preserved. Node 24, six alternating pairs each A/A, A/B and B/A. Median throughput changes below are candidate relative to baseline in each order; A/A is second copy relative to first.

| Workload | A/A wall / CPU | A/B wall / CPU | B/A wall / CPU |
| --- | ---: | ---: | ---: |
| Small buffered | -6.4% / -16.1% | -10.1% / -22.7% | -7.3% / -15.0% |
| Dense buffered | +7.6% / +7.5% | +1.7% / +1.5% | +11.3% / +12.5% |
| Progressive without boundary | -0.8% / -2.1% | -6.3% / -10.7% | -8.9% / -12.1% |
| Progressive first chunk | +3.7% / +5.0% | +7.6% / -6.3% | -7.8% / -0.6% |
| Progressive last chunk | -3.5% / +1.3% | -12.4% / -10.6% | -1.0% / -6.3% |
| Async joined | -3.9% / -7.8% | -3.2% / -16.0% | +3.6% / +8.6% |
| Cancel read | -6.6% / +5.5% | -1.0% / +1.2% | -1.2% / -8.1% |
| Abort read | -4.0% / -5.9% | -6.6% / -11.3% | -4.2% / -11.6% |
| Async grouped report | -0.1% / -2.8% | -4.7% / -4.0% | -14.1% / -13.5% |

All nine output digests matched. The refined candidate does not meet the frozen sustained regression criterion (greater than 15% in both orientations outside A/A noise). The small buffered CPU result is noisy and negative; the grouped report also shows a real possible cost from tracking. Do not interpret this as a speed improvement or proof of zero overhead. The reliability fix is the reason for the trade-off.

- Strict core tests: 217/217 on each Node host. Both packed checks pass with TypeScript 5.4.5 and 5.9.3. The actual view compiles and runs in 24 compiler/JSX/resolution/host combinations.
- Historical HTTP/2 receipt is byte-identical. The paused 50,000-row ordered report remains 5,037,842 bytes / 50,002 chunks, SHA-256 d7bf048d4a5c347d7d8e8358a0b58b5f5a033efee8111e0b98972c21a851124e; one cursor release.
- Actual documentation builds at root and /lume-ssr/ with pinned Lume Docs 0.44.0 e8300f1dec69554245530dbe413a21082b2dc560: each 17 HTML files, 775 local links/assets, 357 fragments, 34 GET/HEAD byte checks, 404. No new browser test: the changed behavior is server-side, and normal HTTP bodies matched.
- Installed archives: 0.9.2, 77,972 B, SHA-256 8e3777b2408476c0ad8be5b8d7e534c26816260284fb1b4e07539fbaef8bf466; 0.9.3, 78,670 B, SHA-256 b3e374d57a6d5ab6f003e8c80cbc46f2395265bf38976cdd8e8f6f7fa7db7cf4. Same 55 package files; only three implementation files, two guides, changelog and version metadata differ. Type declarations and dependency surface are unchanged.

## Repeat

Pack exact base 77c533ea78604937f994654116f3a3654a1df007 and the candidate checkout separately. Install each tarball in its own temporary ESM consumer, with Node 24.24.0 as the verifier and TypeScript 5.9.3 available. In each consumer copy view.tsx, worker.mjs and verify.mjs from this directory, then:

```sh
tsc --strict --module NodeNext --moduleResolution NodeNext --target ES2022 --jsx react-jsx --jsxImportSource lume-ssr view.tsx
ulimit -c 0
node verify.mjs /absolute/path/to/node18 baseline # use candidate for 0.9.3
node verify.mjs "$(command -v node)" baseline     # likewise candidate
```

For the typed matrix install the test tools separately as npm aliases typescript@5.4.5, typescript59@npm:typescript@5.9.3 and node-linux-x64@18.20.8; run typed-check.mjs with absolute consumer/tools directories. For the cost runs pass both installed src/index.js paths to bench/guard-cost/compare.mjs and cost.mjs with `node --expose-gc`, ROUNDS=6, in A/A, A/B, B/A order. Run retention.mjs with the installed entry path and `node --expose-gc`.
