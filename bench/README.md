# String rendering benchmark

Choose a benchmark that matches what you want to build. The reports contain the exact package versions, test setup, raw observations and conclusions. They do not establish one renderer as the fastest for every workload.

| Question | Report |
| --- | --- |
| How quickly can it render ordinary HTML? | [Mixed pages and text](mixed/README.md) |
| What changes when I use it in a real app? | [Kita and Preact feature comparison](app-adoption/README.md) |
| How do ordered streams behave with large reports? | [50,000-row report](sequence/README.md) |
| What happens when requests overlap or a client stops reading? | [Concurrent and disconnected readers](concurrent/README.md) |
| Did a proposed optimization actually help? | [Inventory and report profile](render-profile/README.md) |

## Original fixed-table benchmark

The fixed 100-row fixture below remains useful for historical comparisons.

Run from the project root with the locked adapters.

```sh
npm ci --prefix bench
for run in 1 2 3; do NODE_ENV=production node bench/index.js; done
```

Each adapter builds the same page, including navigation, 100 rows with five
columns, and text requiring escaping. Kita 4.2.13 uses its opt-in safe flag
for dynamic fields. Outside the timed loop the harness checks output against
Lume after normalizing equivalent quote and greater-than spellings in this
fixture. Missing adapters or mismatches mark the run failed.

Each process warms up with 200 pages and times 1,000 per adapter in a fixed
order. Use medians, record engine and CPU conditions, and compare multiple
paired runs before drawing conclusions. These numbers include construction
and serialization. They say nothing about async latency, memory, hydration or
throughput of a deployed application. [See the recorded runs](../docs/design/EVOLUTION.md).

For a paired comparison, extract a known baseline's ESM source and package.json
into an empty directory. This example uses the starting commit. Run the command
from the repository root.

```sh
base=$(mktemp -d)
git archive f21c1e9 src package.json | tar -x -C "$base"
NODE_ENV=production node bench/index.js --compare "$base/src/index.js"
```

This runs both versions in one process, alternating order across ten pairs.
Each sample uses 500 warmups and 4,000 measured pages. The output check
runs on each sample.

## Slow reader

Compare attempted writes and cumulative UTF-8 bytes with the first prerelease.
Use the same runtime for both commands.

```sh
base=$(mktemp -d)
git archive ae927ef src package.json | tar -x -C "$base"
node bench/stream.mjs "$base/src/index.js"
node bench/stream.mjs
```

All 256 eager results are ready before the first read. Each contains an index
and 64 KiB of text. The script yields a turn between reads and cancels after
the ninth. Expect 0, 1 and 9 writes on the demand-driven implementation.
This measures the stream controller boundary. Application memory, retained
strings and transport buffering are separate. For a V8-only cleanup probe,
run `node --expose-gc scripts/check-retention.mjs`.
