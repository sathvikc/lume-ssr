# Restrict new readonly inputs to stable normalized shapes

**Correction to the unpublished 0.10.0 candidate** 81c2193ab5833d5845c99744b2df24a912621c56. The earlier [readonly child fix](../README.md) was right to accept frozen child trees, but its broad JSX-managed readonly extension was not safe for narrower component shapes.

The JSX factory flattens nested arrays and removes null, undefined and booleans. A readonly array of nested rows passed to a mutable string[][] component, or a readonly tuple with a required null/boolean/undefined slot, can type-check against the first candidate but fail at runtime. Keep the original mutable and already-declared readonly branches exactly as they were; constrain only the **new** readonly JSX input extension:

- Broad Child[] (including compatible unknown[]/any[] lists) accepts recursive readonly Child arrays; the outer normalized list remains mutable.
- Narrow ordinary lists gain readonly arrays of flat compatible leaves, not nested array members or filtered holes. A declared array member does not imply runtime nesting is preserved.
- New readonly fixed and required-prefix variadic tuples must have stable positions, not nested arrays, filtered slots or unknown/any tuple members. A finite optional tuple can supply the full stable required form or omit one safe trailing optional slot. Explicit undefined placeholders or ambiguous optional/rest shapes are refused. Some annotated optional tuple intersections conservatively refuse the omitted suffix even when the full stable form works; callers can declare readonly props on a plain function or use a mutable tuple as before.
- Preserve earlier mutable and already-readonly prop checks even where existing factory normalization is not modeled precisely. Direct factory calls remain subject to the earlier caller-responsibility contract; this is not an arbitrary shape validator.

The intermediate stricter check failed the TS5.4 standard packed annotated string tuple controls: that compiler retains impossible primitive-and-array intersections in Component tuple types. [Recorded rejection](intermediate-ts54.txt). The final condition ignores only primitive/array intersections that cannot represent actual array objects, while still rejecting object array-like thenable slots (added compile-only negative). The helper does not run at runtime. No changes to Child, renderer behavior, version or dependencies beyond the earlier minor contract.

## Frozen evidence

[Unsafe fixture](unsafe.tsx) and [conservative controls](conservative.tsx) retain expected-error annotations for the regular packed suite; the [matrix](matrix.mjs) strips only those annotations to record actual diagnostics. [Valid and historical mutable controls](controls.tsx) execute only the valid cases. Both compiler versions, classic/automatic/development JSX and NodeNext/Bundler (12 configurations), both actual Node hosts.

| Diagnostics per configuration | 0.9.3 baseline | 0.10.0 blocked | Corrected0.10.0 |
| --- | ---: | ---: | ---: |
| Unsafe readonly nested/filtered cases | 6 | 0 | 6 |
| Conservative shape controls | 9 | 2 | 9 |
| Valid readonly/mutable controls | 8 | 0 | 0 |

All six unsafe shapes are actual TypeErrors when deliberately emitted despite diagnostics, across all three packages and both hosts; they must not be newly accepted by JSX. The six include annotated nested and annotated null-slot cases. The conservative controls cover mixed nested lists, filtered holes, required variadic holes, optional/rest, multi-optional placeholders, unknown/any tuples, never and annotated boolean slots. The ten valid controls include ordinary/annotated broad readonly and async children, flat/narrow immutable lists, fixed/optional/variadic tuples, unknown/any lists and empty never[]; their outputs match exactly across each phase, both hosts and all transforms. No runtime change. [Baseline raw receipt](baseline.json), [blocked raw receipt](blocked.json), [corrected raw receipt](corrected.json).

The original [corrected matrix](../corrected.json) still removes all216 previously frozen diagnostics and preserves its15 negatives, read-side migration and exact byte output. The regular packed suite retains its four annotated negatives and positive controls; it adds the shape tests and array-like thenable negative. The [annotated optional probe](optional-annotated.tsx) remains conservatively refused for an omitted suffix while its full stable tuple succeeds; [observed diagnostic](optional-annotated.txt). No general React-style prop inference or type-level validation of arbitrary component code.

Replay using the exact baseline and blocked packs named in the parent README and the final corrected pack. Install each separately in an ESM consumer with TS5.4.5/5.9.3 and Node18.20.8 tools:

```sh
node bench/readonly-children/shape/matrix.mjs /path/to/old /path/to/tools baseline
node bench/readonly-children/shape/matrix.mjs /path/to/blocked /path/to/tools blocked
node bench/readonly-children/shape/matrix.mjs /path/to/corrected /path/to/tools corrected
node bench/readonly-children/matrix.mjs /path/to/corrected /path/to/tools candidate
```

The matrix's deliberately emitted unsafe fixture is a local synthetic test, not a usage recipe. The ordinary package check compiles it as expected errors and executes only safe controls.

The final corrected archive stays at unpublished0.10.0,80,073B SHA-256 e8a66feffab16de1b49163a351f9a8edce8fec9513a2f1f39c392ef410ce3bcb. The blocked archive was79,198B SHA-2568bd73fd59e1982b742cd0055fb59a1d1a7aa60d998f3dbb15d95d992bf34950c. Same55 files; only types/index.d.ts, API guide and changelog differ from the blocked archive. All13 runtime source files remain byte-identical to0.9.3, no package dependency or runtime code change; no speed claim. Full final packed TS5.4.5/5.9.3 suites and strict217 core tests each host pass, including all historical annotation/key/generic controls. Prior HTTP2 receipt byte-identical, paused50k report5,037,842 bytes/50,002 chunks exact SHA-256d7bf048d4a5c347d7d8e8358a0b58b5f5a033efee8111e0b98972c21a851124e, one release. Both pinned Docs0.44.0 mounts pass17 HTML/777 local links/assets/359 fragments/34 GET+HEAD/404. No fresh browser run, because JS implementation and verified HTML output are unchanged.

All32 actual scoped provider configurations pass again on the final correction:16 TS5.4 separate classic/scoped automatic and16 TS5.9 original mixed-file checks with React18/19, Preact and Hono. The [new coexistence receipt](coexistence.txt) matches the earlier supported outcomes exactly. No earlier provider-negative control was removed or broadened.
