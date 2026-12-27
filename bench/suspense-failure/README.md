# A synchronous Suspense failure must not orphan its fallback

**Result: fixed in 0.9.2.** In the installed 0.9.1 renderer, a child that failed during synchronous conversion inside Suspense could leave an already-started fallback promise unobserved. Catching the primary render error did not prevent the secondary rejection from terminating a strict Node process and dropping an unrelated request.

The fixture uses a typed JSX boundary with a synthetic promise-like child whose `then` accessor throws. This is an intentionally malformed child adapter; the fallback contains an eager promise and a lazy value. A progressive fallback must still be synchronous if it is used. In resolved rendering it is unused. The previous renderer already observed unused native fallback promises for successful synchronous children, resolved content and invalid asynchronous fallbacks; this is the missing synchronous child-failure path.

The fix observes existing native fallback promises on that path using the same narrow discard observer, then rethrows the exact original error. It does not start the lazy fallback, call skipped array getters, invoke `onError` for a synchronous child throw, turn the throw into an asynchronous recovery, cancel caller-owned work, or change any valid markup. Failures before the built-in is entered (including JavaScript argument evaluation or generic component preprocessing) and promises discarded by application components remain application-owned. Use a synchronous fallback and pass request cancellation to the actual data operation.

The [Node 24 strict unhandled-rejection mode](https://nodejs.org/download/docs/latest-v24.x/api/cli.html#--unhandled-rejectionsmode) raises an unhandled rejection as an uncaught exception. [ECMAScript's promise resolving functions](https://tc39.es/ecma262/2024/multipage/control-abstraction-objects.html#sec-promise-resolve-functions) also account for a throwing `then` property access. The renderer's existing synchronous inspection contract is intentionally unchanged.

## Reproduce

Use the actual 0.9.1 archive from commit `6eb2c3ef9093a1f09fb5d5d8b90d7c9b0dd0c18c` (SHA256 `5b8f448d486f070265cefb1e64838ab0490f2a4551e7be7ddaa4caea56fa0a80`) and a fresh 0.9.2 archive (SHA256 `8e3777b2408476c0ad8be5b8d7e534c26816260284fb1b4e07539fbaef8bf466`). Use a separate installed consumer for each archive. No server dependency is needed.

From the repository root on Linux with Node 24:

```sh
checkout="$(pwd)"
tools="$(mktemp -d)"
npm install --prefix "$tools" typescript@5.4.5 typescript59@npm:typescript@5.9.3 node-linux-x64@18.20.8
demo="$(mktemp -d)"
cd "$demo"
npm init -y
npm pkg set type=module
npm install /absolute/path/lume-ssr-0.9.2.tgz
cp "$checkout"/bench/suspense-failure/{view.tsx,worker.mjs,verify.mjs} .
node "$tools/node_modules/typescript59/bin/tsc" --strict --target ES2022 --module NodeNext \
  --moduleResolution NodeNext --jsx react-jsx --jsxImportSource lume-ssr view.tsx
node --unhandled-rejections=strict verify.mjs "$(command -v node)" candidate
node --unhandled-rejections=strict verify.mjs "$tools/node_modules/node-linux-x64/bin/node" candidate
node "$checkout/bench/suspense-failure/typed-check.mjs" "$demo" "$tools"
```

For the historical archive, repeat in a fresh consumer and substitute `baseline` for `candidate` in both verifier calls. The baseline workers intentionally terminate after a controlled promise rejection. The controller checks their strict exit status rather than adding an unhandled-rejection hook.

## HTTP results

The controller starts a loopback HTTP worker for each mode. It verifies a valid response, starts an independent request and receives its first bytes, then makes the broken request. Four modes observe the exact primary error and send an application-owned 500. The fifth sends an actual progressive 200 shell before a held failure invokes a recovery that constructs the broken nested boundary. The application aborts that already-committed body; it cannot change the status to 500. Only then does the controller release the unused fallback's rejection. No timed race, actual database, real user data or application-side global error handler.

| Path | Failed request on both versions | Independent request, 0.9.1 | Independent request, 0.9.2 |
| --- | --- | --- | --- |
| renderToString | 500 complete | Truncated | Complete |
| Resolved htmlResponse | 500 complete | Truncated | Complete |
| Progressive htmlResponse, pre-shell | 500 complete | Truncated | Complete |
| sequenceResponse mapper | 500 complete | Truncated | Complete |
| Progressive recovery after shell | 200 incomplete | Truncated | Complete |

The exact same five cases ran on Node 18.20.8 and 24.24.0. All ten baseline workers exited 1 on the secondary rejection; all ten candidate workers exited 0 after the independent response finished. The candidate never starts the lazy fallback or reads the skipped getters; the ordered cursor returns once. Normal string/resolved/ordered output is 42 bytes and normal progressive output 503 bytes, with identical per-mode hashes before and after.

Receipts: [baseline Node18](baseline-node18.json), [baseline Node24](baseline-node24.json), [candidate Node18](candidate-node18.json), [candidate Node24](candidate-node24.json), [24 pinned compiler/host executions](evidence-types.json). The primary error identity, normal output and cleanup are asserted rather than inferred from HTTP status alone. The fixture buffers the complete body to choose a 500 in the first four paths; it is not a production server adapter. The late path explicitly exercises the already-started body. This proves a narrow renderer-owned failure cleanup path, not general process isolation or arbitrary promise cancellation.

## Cost and other regressions

The existing [guard-cost comparator](../guard-cost/compare.mjs) ran progressive-first (100 rows plus a boundary) and async-joined (boundary, async select options and textarea) for six alternating pairs per A/A, A/B and reversed B/A comparison on Node24. Both workloads preserved exact complete HTML hashes. Positive throughput changes favor the second identical A in A/A or candidate B in either other order.

| Workload | A/A wall / CPU | A/B wall / CPU | B/A wall / CPU |
| --- | ---: | ---: | ---: |
| Progressive first | -4.7% / -4.7% | +0.4% / -0.4% | -12.1% / -16.0% |
| Async joined | -3.6% / +10.7% | -9.4% / -16.0% | +7.5% / +12.8% |

See the [raw samples](cost.json). Timing varies with module order and the A/A control; an overhead in the successful path cannot be ruled out, and no speed improvement is claimed. The success path adds no new explicit promise, iterator or DOM allocation. Correct failure handling warrants the small change.

Both strict suites passed all 212 tests. The complete installed six-entrypoint and typed consumer checks passed TS5.4.5/5.9.3 (NodeNext/Bundler, classic/automatic/development), together with the same fixture's 24 compiler/host runs. All existing Chromium streaming checks passed in Chrome156. Historical HTTP/2 receipt and paused 50,000-row report output (5,037,842 bytes, 50,002 chunks, one cursor release) matched exactly. Both actual documentation mounts passed their pinned Lume Docs build/link/preview checks. Package paths remain 55, with only stream.js, version metadata, the stream reference and changelog changed in the pack; 77,850 to 77,972 compressed bytes (+122). No new dependency or declaration change.
