# Render readonly data arrays

The 0.10.1 declaration for renderArray requires a mutable array. Its existing implementation only reads an array's length and elements and snapshots the remaining values after asynchronous work starts. Static navigation tuples, frozen report rows and readonly data from a shared model already work at runtime. Requiring a copy or cast is unnecessary.

**Decision:** use readonly T[] for both input overloads. This also accepts mutable arrays. Keep the callback item type and synchronous/possibly asynchronous results as before. The helper is not a JSX children normalizer, generic iterable adapter, deep immutability guarantee or sanitizer. The callback receives each item as supplied. Its result is trusted markup; put data inside an element or escape it explicitly. No runtime change. An independently authored mutable-only function assigned to typeof renderArray is no longer structurally compatible. Change its input to readonly T[]; this is a minor 0.x contract change, so the final version is 0.11.0 rather than the unpublished 0.10.2 test package.

## Actual installed consumer

[Fixture](consumer.tsx) uses a frozen inventory list, const navigation tuple, frozen numbers, root and render subpath imports, explicit and inferred generic calls, mutable controls, gated mixed and async JSX rows and an empty readonly list. It checks compile-time item types and sync result, actual ordered callback calls, exact output and no mutation of frozen data. No assertions or casts to force readonly values into the function.

| Per compiler/JSX/resolution configuration | Baseline 0.10.1 | Initial candidate 0.10.2 |
| --- | ---: | ---: |
| Positive-program diagnostics | 10 | 0 |
| Expected negative call/assignment sites rejected | 9 | 9 |
| Actual runtime output | Exact | Exact |

Seven valid readonly call sites are rejected by the baseline plus three downstream diagnostics; 120 total legitimate-program diagnostics across 12 configurations become zero. Nine originally annotated negatives are also compiled without annotations and all nine candidate errors are on the expected lines: Set/array-like, wrong callback/narrower tuple member, number/array return, required extra callback parameter, wrong async result assignment and attempted mutation of a readonly row property. The corrected tuple mapper retains its literal union; the mutable list remains synchronous. The potentially async overload still returns string | Promise<string> because an empty input immediately returns a string.

TypeScript 5.4.5 and 5.9.3 × NodeNext and Bundler × classic, automatic and development JSX. All 24 valid emitted runtime executions per version (both actual Node18.20.8 and Node24.24.0) yield the same exact JSON, including escaped HTML. The baseline compilation deliberately emits despite errors to establish existing runtime support; the invalid negative program is never executed.

[Original diagnostics and runtime output](baseline.json) · [Corrected diagnostics and runtime output](candidate.json). Each unique raw trace is stored once; the 12 configurations index those traces without discarding any compiler output. Both compact receipts reproduced byte-for-byte. The initial candidate was packed as 0.10.2 before the structural stand-in issue was verified. The final 0.11.0 package has exactly the same declaration and runtime files as that candidate, differing only in metadata, migration wording and changelog.

## Reproduce

Pack and install the exact approved 0.10.1 baseline commit `2ede180205943c3b198fab743cb29bf19b4bb2de` and the candidate separately, in temporary ESM consumers. Then install the compiler/host test tools separately (Linux x64 Node binary; use a matching local tool for other systems):

```sh
npm install --prefix /path/to/tools typescript@5.4.5 typescript59@npm:typescript@5.9.3 node-linux-x64@18.20.8
node bench/readonly-data-array/matrix.mjs /path/to/old-consumer /path/to/tools baseline
node bench/readonly-data-array/matrix.mjs /path/to/new-consumer /path/to/tools candidate
```

The regular packed consumer checker also compiles and runs this fixture across both resolution modes and all three transforms, with each installed compiler. Running the matrix against final 0.11.0 changes its version field; all other inputs are identical. The [stand-in fixture](stand-in.ts) is a compile-only separate probe tested against actual installed final 0.11.0 and baseline with both pinned compilers and both resolutions: four baseline compiles exit0, four final compiles reject only the mutable-only stand-in, with the readonly replacement accepted. [Actual diagnostics](stand-in.txt). Run tsc --strict --noEmit --module NodeNext --moduleResolution NodeNext --target ES2022 stand-in.ts from the respective consumer; use ESNext/Bundler for the second resolution mode.

## Regression and package scope

- All 222 strict core tests pass on Node18.20.8 and24.24.0, including one frozen-data regression. Both complete installed package checks passed TS5.4.5 and5.9.3 on the initial candidate; final packed declarations/runtime are identical and the stand-in probe runs on the final package.
- Historical native HTTP/2 receipt is byte-identical on Node24; also compared exact baseline/candidate Node18 receipts, which match each other. Node18's flow-control counters differ from Node24 (4 rather than16 paused rows,64 rather than16 drain waits); no universal buffering claim. The paused 50,000-row ordered report retains 5,037,842 bytes,50,002 chunks, SHA-256 d7bf048d4a5c347d7d8e8358a0b58b5f5a033efee8111e0b98972c21a851124e, one release and no abort.
- Both real site builds with the existing pinned Docs0.44.4 pass check --all-links, build and loopback preview audit: 17 HTML files,781 local links/assets,363 fragments,34 GET/HEAD comparisons and404 per mount. No new site/browser interaction; no fresh browser test for identical JS and verified HTML behavior.
- Final package archive 80,399→80,572 compressed bytes (+173), 255,260→255,805 unpacked (+545), same 55 paths. All 13 JS implementation files byte-identical; only declarations, version metadata, API guide and changelog differ. Baseline SHA-256 d82048e112e5cfcf7171015772d033ee96add7d1e2b955523a43c6c744ef36ca; historical 0.10.2 test archive 80,494 B SHA-256 67576b7ec682e916d3075d3c47d1c00e214c3aeeda13974ad6db9ebe8df79025; final 0.11.0 SHA-256 e99c48cdcb9b1b9440c99a463bc531ba5ed37a4fe718a3696b9db6904a017bc5. No runtime JavaScript, dependency, export or browser payload change from the declaration. No new performance measurement or speed claim.
