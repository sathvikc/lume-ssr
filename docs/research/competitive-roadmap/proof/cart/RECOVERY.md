# Verification provenance

The initial cart experiment completed two runs of the full eight-case matrix in each of Chromium 158.0.8127.0 and Firefox 162.0.1 (16/16 each run). A temporary execution volume reset afterward, losing the working copy and raw result file. The experiment source and test harness were reconstructed from their original inputs and final edits. The earlier raw result file was not recreated from summary statistics.

On 2026-12-23 around 16:50 UTC, the restored proof was independently re-packed from commit ada362bd1fa54a833d03319b54811627f8b2d1e7, installed in a clean Node v24.24.0 consumer using the pinned tools, compiled and executed against the same two browser versions. The full 16-case matrix passed again. This directory's result.json is the newly emitted raw machine result. The regenerated lockfile records local pack and pinned test tools.

The npm pack SHA256 was again 937d692a3dc38c248bb3fc3407fad04812d49950b9faf6a41237f051cc5932fd; all 18 installed runtime, declarations and manifest Git blob hashes matched the pinned GitHub values. The compiled cart module SHA256 again matched a5b49957a5d205ea1217a8432e21cb417bfcbe2a13d80a76b9f276218b412b0c. Both browser payload figures, module counts and reported transfer sizes exactly reproduced the earlier observations. See README.md for scope and limitations.
