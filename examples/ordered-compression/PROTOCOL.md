# Acceptance protocol

Compare identical ordered HTML in identity, default native gzip, and native gzip with Z_SYNC_FLUSH per input chunk. Use actual Node HTTP/1.1 loopback and incremental decoded body; hold the first cursor row. Verify complete bytes against independently assembled expected HTML, encoding/CSP and entity length. Browser with JavaScript disabled must see heading while held on identity and flushed route, exact literal rows and footer after release. Default gzip is a real native alternative.

Use deterministic poorly compressible large payload to observe paused HTTP reader demand and exact integrity; disconnect while source waits. Record actual pull counts and drain events, no universal memory/latency claim. Test cleanup, late failure without footer and HEAD/preflight without cursor. Explicit modes are fixture routes, not a complete negotiator. Runtime/version/package unchanged.

**Review correction gate:** Check deterministic GET/HEAD status and applicable response metadata for success, preflight and full-capacity rejection across all modes. Perform HEAD first on a fresh ID; verify zero task creation, cursor acquisition and raw HTTP/1.1 body bytes. Also check unsupported encoding and invalid method. Preserve actual compressed/decoded bytes and cursor cleanup.
