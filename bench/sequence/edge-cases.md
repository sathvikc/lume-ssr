# Ordered sequence iterator correction · 0.5.1

An independent review found that 0.5.0 could leave a rejected discarded child unobserved, call an iterator through a shadowable method property, and turn a harmless descriptor lookup into a read error. The follow-up found five adjacent failures. These are iterator protocol and cleanup corrections, not a change to the public API.

| Strict isolated subprocess | Actual 0.5.0 | Actual 0.5.1 |
| --- | --- | --- |
| done getter throws; own value is rejected Promise | Unhandled discarded value | Primary error, return once |
| Callable next has its own call:null property | TypeError | Normal result |
| Normal done, proxy descriptor throws | Unexpected read error | Normal close, no return |
| Descriptor trap synchronously aborts at done | Cursor return lost | Abort reason, return once |
| next result then getter throws; own value rejects | Unhandled discarded value | Primary error, return once |
| return result then getter throws; own value rejects | Unhandled discarded value | Cleanup error, no orphan |
| return result proxy descriptor throws | Unexpected cancellation rejection | Cancellation succeeds |
| Invalid async factory's next getter throws | Unhandled invalid factory rejection | Primary error |
| Unused value accessor | Not invoked | Not invoked |

All eight defects reproduced on both actual Node 18.20.8 and 24.24.0 in separate strict subprocesses. All nine cases pass on 0.5.1; full suite 190/190 on each runtime. [Raw receipts](evidence/edge-cases.json) include statuses and error messages. The new code observes accessible own data values on a best-effort basis and never reads an unused value accessor. A descriptor trap may still execute application code or hide a value; inaccessible and already-started application work cannot be guaranteed to stop. It preserves primary reader/cleanup errors, checks for cancellation after lookup and invokes next with Reflect.apply. Public type, dependency and existing ordered-report behavior remain unchanged.

## Same workload, patch comparison

Repeated the original frozen 50,000-row worker with both installed 0.5.0 and 0.5.1 using the sequence path, two seven-pair confirmations with reversed start order per immediate and paused sink; independent-copy 0.5.0 A/A, fresh warmed processes. The gate was detect a consistent median slowdown above 15%, not choose a favorable run. All outputs, 50,002 chunks, demand and cursor counts matched the original digest.

| Sink | Round | 0.5.0 median ms | 0.5.1 median ms | Paired median change |
| --- | --- | ---: | ---: | ---: |
| Immediate | 1 | 161.40 | 161.82 | +1.96% |
| Immediate | 2 | 163.09 | 165.50 | +0.60% |
| Paused | 1 | 218.17 | 211.52 | −0.85% |
| Paused | 2 | 215.52 | 221.26 | +3.11% |
| Immediate | Duplicate A/A | 168.31 | 161.00 | +0.04% |
| Paused | Duplicate A/A | 222.70 | 221.83 | −0.74% |

No consistent material slowdown in these paired medians; individual immediate pairs ranged from −7.9% to +41.9%. This is not a speed improvement or production latency claim. [Raw benchmark](evidence/patch-benchmark.json.gz) and the [original 0.5.0 study](README.md) are distinct.

The 0.5.1 pack has the same 54 paths as 0.5.0; sequence.js, package version and two Markdown documents are the only changed packaged content. SHA256 `964de5dfaed451046aeeeebbcba6dd69415feb3b807e1d4b193825e86c93a069`. Actual installed package/export/TSX checks pass. The original browser and HTTP receipt (0, 1, 4 and 50,000 rows, escaped text, held header, failure and disconnect) repeated byte-identically, with the same Chrome 156.0.8078.4 sandboxed configuration. No new browser behavior or runtime API.

Reproduce using separately installed exact packages and the same tooling as the original study:

```sh
node scripts/consumer/sequence-edge.mjs /absolute/0.5.0/node_modules/lume-ssr/src/index.js --observe
node scripts/consumer/sequence-edge.mjs /absolute/0.5.1/node_modules/lume-ssr/src/index.js
node bench/sequence/patch-compare.mjs /absolute/0.5.0 /absolute/0.5.1 /absolute/duplicate-0.5.0
```
