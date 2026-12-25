"""Summarize every paired trial; no filtering or selection."""
import gzip
import json
import statistics as st
import sys

with gzip.open(sys.argv[1], "rt") as source:
    data = json.load(source)

def latency(r, prefix, key):
    return st.median(c[key] for c in r["clients"] if c["id"].startswith(prefix))

def mb(value):
    return value / 1048576

metrics = {
    "firstRowMs": lambda r: st.median(c["firstMs"] for c in r["clients"]),
    "fastMs": lambda r: latency(r,"f","totalMs"),
    "slowMs": lambda r: latency(r,"s","totalMs"),
    "clientWallMs": lambda r: r["wallMs"],
    "serverWallMs": lambda r: r["server"]["elapsedMs"],
    "serverCPUms": lambda r: sum(r["server"]["cpu"].values()) / 1000,
    "sampledRSSMiB": lambda r: mb(r["server"]["peaks"]["rss"]),
    "sampledHeapMiB": lambda r: mb(r["server"]["peaks"]["heapUsed"]),
    "processMaxRSSMiB": lambda r: r["server"]["maxRSSKiB"] / 1024,
    "postGCHeapDeltaMiB": lambda r: mb(r["server"]["postGC"]["heapUsed"] - r["server"]["baseline"]["heapUsed"]),
    "postGCRSSDeltaMiB": lambda r: mb(r["server"]["postGC"]["rss"] - r["server"]["baseline"]["rss"]),
    "sampledReadableKiB": lambda r: r["server"]["peaks"]["readable"] / 1024,
    "sampledWritableKiB": lambda r: r["server"]["peaks"]["writable"] / 1024,
}

def summary(group):
    result = {}
    for name, metric in metrics.items():
        a = [metric(pair["a"]) for pair in group["pairs"]]
        b = [metric(pair["b"]) for pair in group["pairs"]]
        changes = [100 * (right / left - 1) for left, right in zip(a,b) if left != 0]
        result[name] = {
            "aMedian": st.median(a), "bMedian": st.median(b),
            "pairedMedianPct": st.median(changes) if changes else None,
            "pairedMinPct": min(changes) if changes else None,
            "pairedMaxPct": max(changes) if changes else None,
        }
    return result

runs = [r for g in data["runs"] for p in g["pairs"] for r in (p["a"],p["b"])]
slow_produced = [s["yielded"] for r in runs for s in r["midway"]["requests"] if s["id"].startswith("s")]
heap_delta = [metrics["postGCHeapDeltaMiB"](r) for r in runs]
print(json.dumps({
    "node":data["node"], "cpu":data["cpu"], "rows":data["rows"],
    "trials":len(runs), "completeClients":sum(c["complete"] for r in runs for c in r["clients"]),
    "canceledClients":sum(not c["complete"] for r in runs for c in r["clients"]),
    "completeBytesPerTrial":sum(c["bytes"] for c in runs[0]["clients"] if c["complete"]),
    "canceledPrefixBytes":sorted(set(c["bytes"] for r in runs for c in r["clients"] if not c["complete"])),
    "canceledRowsProduced":sorted(set(s["yielded"] for r in runs for s in r["server"]["requests"] if s["id"].startswith("d"))),
    "slowRowsProducedAtObservation":[min(slow_produced),max(slow_produced)],
    "peakSources":sorted(set(r["server"]["peakLive"] for r in runs)),
    "postGCHeapDeltaRangeMiB":[min(heap_delta),max(heap_delta)],
    "groups":{g["name"]:summary(g) for g in data["runs"]},
}, indent=2))
