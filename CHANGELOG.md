# Changelog

## 0.1.0-alpha.1 · 2026-12-23 · unpublished

First standalone prerelease checkpoint from main at f21c1e9. The historical
npm release remains separate. See [verification and rationale](docs/design/EVOLUTION.md).

- HTML-encode style object keys and coerced state IDs. Report a missing
  top-level JSON representation with a TypeError.
- Resolve nested asynchronous children in order across JSX, fragments,
  plugin replacements and Fetch responses. Await list callbacks and trusted
  document slots while preserving immediate synchronous results.
- Observe early boundary failures and skipped promise rejections. Preserve
  child chunks that arrive before their parent markers.
- Distinguish SafeString from arbitrary objects in TypeScript, type
  promise-like children and infer function component results. Add standalone
  ESM and strict TSX package checks.

### Compatibility

- Suspense error callbacks now follow child escaping. Return an element
  for markup. Plain strings will display as text.
- Plugin tag replacements must be primitive strings. A value with only a
  toString method no longer qualifies as a SafeString in TypeScript.
- Root strings, list callback strings and document slots remain trusted
  HTML, including after awaiting. Keep dynamic text inside elements or
  fragments. Await lists or documents when any part can be asynchronous.
- Progressive Suspense still needs inline scripts and a valid place for a
  temporary div. See the [API limitations](docs/api-reference.md#suspense).
