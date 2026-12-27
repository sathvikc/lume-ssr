"""Group V8 sampled self-time by source file and function, not call count."""
import collections
import json
import sys
from pathlib import Path

output = []
for file in sorted(map(Path, sys.argv[1:])):
    data = json.loads(file.read_text())
    nodes = {node["id"]: node["callFrame"] for node in data["nodes"]}
    counts = collections.Counter(
        (nodes[sample]["functionName"], nodes[sample]["url"].split("/")[-1],
         nodes[sample]["lineNumber"] + 1) for sample in data["samples"])
    groups = collections.Counter()
    for (function, url, _line), count in counts.items():
        groups[(function, url)] += count
    output.append({
        "workload": file.stem,
        "receipt": json.loads(file.with_suffix(".json").read_text()),
        "samples": len(data["samples"]),
        "functions": [{"function": name, "file": url, "samples": count}
                      for (name, url), count in groups.most_common()],
        "asyncDispatchDetail": [
            {"function": name, "file": url, "line": line, "samples": count}
            for (name, url, line), count in counts.most_common()
            if url in ("async.js", "jsx.js", "render.js")]
    })
print(json.dumps(output, indent=2))
