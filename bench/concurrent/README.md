# Concurrent ordered HTTP reports

One slow or disconnected client should not force the server to keep producing a whole report. The real transport can still read ahead of the client; application demand is not a network packet schedule.

We compared the existing manual ordered-report stream and the renderSequence async-generator recipe, both from actual installed Lume SSR 0.5.1, through the same Node HTTP pipeline. Eight concurrent loopback clients: four read normally, two pause after the first row and periodically thereafter, two disconnect after receiving the first complete row. Each report has 3,072 synthetic rows at about 4 KiB per row and a cooperative source that pauses every 64 rows. See the [frozen protocol](PROTOCOL.md).

## Results

Node24.24.0, Linux x64, AMD EPYC 9V74 shared host. Five fresh alternating server pairs per confirmation, reversed order in the second; five independent manual/manual pairs to estimate host variation. Medians of per-trial summaries:

| Metric | Manual → sequence (round 1) | Manual → sequence (round 2) | Manual → manual (control) |
| --- | ---: | ---: | ---: |
| First complete row (ms) | 13.9 → 15.1 | 12.7 → 15.9 | 12.2 → 12.6 |
| Fast completion (ms) | 341 → 339 | 328 → 384 | 304 → 334 |
| Slow completion (ms) | 716 → 718 | 717 → 717 | 718 → 713 |
| All-client wall (ms) | 720 → 719 | 721 → 721 | 719 → 718 |
| Server CPU (ms) | 491 → 485 | 485 → 520 | 450 → 488 |
| Sampled process RSS (MiB) | 59.8 → 60.3 | 60.2 → 60.6 | 60.8 → 60.7 |
| Sampled heap (MiB) | 12.8 → 13.3 | 12.8 → 13.3 | 13.3 → 13.0 |

Fast-completion paired median changes were −2.48% and +16.61%, versus +9.81% in the same-code control. Server wall changes were small. No consistent >20% performance or >20% plus 8 MiB absolute memory regression met the predeclared tuning gate. **No renderer change.** This experiment does not establish that either path is universally faster.

All 30 trials passed independent byte and SHA256 checks: six complete reports of 12,880,479 bytes each per trial (77,282,874 bytes total), unique request IDs and escaped text, plus two exact 4,640-byte canceled prefixes. Every trial reached eight live sources; all 240 sources released once, with zero live sources/active requests at measurement end. Post-GC heap was 0.57–0.60 MiB above the warmed baseline, including retained fixture counters and runtime caches. This is not proof of no leak in arbitrary code or a long-running service.

**The practical difference is transport read-ahead:** each canceled client received one row, but the cooperative source had already produced 63. At the scheduled 120 ms observation while the slow readers were paused, the sources had produced 447–959 rows. Sampled aggregate Node Readable and response writable queue peaks were around 33 KiB each; those counters do not include kernel/socket or remote buffers, and samples are not exact maxima. Pausing a client does not immediately stop source reads.

Choose smaller fragments, let Node's pipeline enforce backpressure, and make expensive application work cancellable. Limit report sizes and request concurrency in the application. Monitor actual downstream pressure; do not infer network delivery from stream enqueue or iterator completion. The manual and sequence recipes both work here.

## Reproduce

From the checkout, with Node24 and npm:

```sh
checkout="$PWD"
demo="$(mktemp -d)"
npm pack --ignore-scripts --pack-destination "$demo"
cp "$checkout"/bench/concurrent/{run,server,fixture}.mjs "$demo/"
cd "$demo"
npm init -y
npm pkg set type=module
npm install --offline --ignore-scripts ./lume-ssr-0.5.1.tgz
node --unhandled-rejections=strict run.mjs > results.json
```

The runner imports the actual packaged manual example by its installed file path; the ordinary library entry point provides renderSequence. The sequence generator is the same form as the existing sequence report recipe. The test uses local synthetic data, separate server/client processes and bounded time/response size. State endpoints are benchmark controls, not production endpoints.

[Raw paired trials](evidence/results.json.gz) · [Full metric summary](evidence/summary.json). Recompute summary with `python3 bench/concurrent/summarize.py bench/concurrent/evidence/results.json.gz`. Samples include Node startup/warmup in whole-process peak RSS and the timed region only in sampled heap/RSS; no per-request allocation or universal memory bound. No live-service load, compression or proxy was used. [Node pipeline and backpressure](https://nodejs.org/api/stream.html#streampipelinesource-transforms-destination-callback) describes the transport API.
