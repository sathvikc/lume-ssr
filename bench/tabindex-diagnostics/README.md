# Positive tabindex warnings should not change focus behavior

**Decision:** correct only the opt-in positive tabindex diagnostic in SSR0.9.1. The prior alt/title/href presence checks and other warning rules remain unchanged. The default renderer, types, supported attributes and browser-managed focus have no new behavior.

The [WHATWG tabindex rules](https://html.spec.whatwg.org/multipage/interaction.html#the-tabindex-attribute) use [HTML's integer parser](https://html.spec.whatwg.org/multipage/common-microsyntaxes.html#rules-for-parsing-integers), not JavaScript's Number conversion; the reflected tabIndex property accepts the signed Web IDL long range. A positive value can put a control before the natural document order. The familiar native button is sufficient to reproduce the problem, with no app script. The warning is still a local heuristic, not a DOM-wide focus or accessibility audit.

## Actual installed baseline and candidate

Chrome156.0.8078.4, Playwright1.64.1, Node24.24.0, real loopback HTML under CSP script-src none and JavaScript disabled. Thirty native buttons cover canonical numeric/string values, common camel/upper/mixed case spellings, ASCII integer-prefix behavior, false/null/omitted/inherited/non-enumerable props, overflow, duplicate-cased attributes and ordinary zero/negative values. Manual native HTML and independent Preact11.3.0/SSR6.8.4 confirm the five conventional case/spelling controls. Each browser path records actual reflected tabIndex and native Tab key order.

| | Baseline0.9.0 | Candidate0.9.1 |
| --- | ---: | ---: |
| Positive browser tabIndex values | 12 | 12 |
| Missed positive warnings | 6 | 0 |
| False positive warnings | 10 | 0 |
| Static full document bytes | 5,705 | 5,705 |
| Native Tab stops | 28 | 28 |

The same thirty ordinary serialized elements are byte-identical, including hostile-looking escaped attribute/text and no injected img. Positive controls receive Tab focus in increasing order, followed by the zero/default controls in document order; negative controls are skipped. Literal `0x10`, `0.5`, `.5`, a bare true attribute and out-of-range `2147483648` are not reflected positives here, while `7more` and `1e2` parse to 7 and 1. This is browser error recovery, not advice to write nonconforming values. The check respects the first emitted case-insensitive attribute; a false/null/undefined value emits nothing and does not shadow a subsequent one.

More importantly, enabling diagnostics in the baseline changes real output for three unusual but supported direct factory inputs. Each variant uses a freshly constructed value to rule out shared fixture state:

| Source | Baseline warnings disabled | Baseline warnings enabled | Candidate either way |
| --- | --- | --- | --- |
| Stateful tabindex getter | 0, one read | 4, three reads | 0, one read |
| Object with stateful toString | 0, one conversion | 5, two conversions | 0, one conversion |
| Symbol | literal Symbol(1) attribute | TypeError, no element | same literal attribute |

Actual browser focus values change from zero/zero/zero to positive 4/5 and a missing third node in the baseline enabled variant (the fixture catches the throw). Candidate enabled and disabled browser traces are identical, including all three native buttons. Unknown accessor or object values are deliberately not diagnosed instead of pre-reading/coercing them or predicting a later duplicate. This avoids changing the serializer's behavior for these cases; arbitrary Proxy traps, other warning rules or user warning callbacks are not covered.

Synchronous, resolved and ordered output exactly matches at 5,586 bytes (SHA-256 546bb5fc21b6bc161efbcae4a085d961f4ad6030141f8d03d1b9beb0cc16b32a); progressive response at 6,040 bytes (SHA-256 b915339399e37192be2fa1d41fb1b37452f79616b1ad7041b9c133bf09fba075) is identical before/after. Warning counts across all four paths are 16→12. The progressive body is checked for a nonce swap and exact digest, not a new progressive-browser timing proof. [Baseline browser receipt](baseline.json) and [final candidate receipt](candidate.json) contain the per-case warnings, exact HTML, DOM and keyboard traces. Final candidate receipt reproduces byte-identically.

## Cost and regression checks

The final change examines only own enumerable keys in the optional warning plugin, skips nonmatching key lengths and sees no accessor value. Ordinary rendering does not enter this plugin unless enabled. No serializer hot path or types changed. The a11y module grew from 2,780 to 3,900 raw bytes (gzip -n 1,166→1,519 bytes); archive size is recorded below. No new dependency.

Paired installed inventory fixture: the existing five Request/Response paths (index, filtered and hostile-looking query, two native forms), 500 operations per sample, 100 warmups, six alternating pairs per fresh process, GC requested outside each sample, identical 6,661 bytes and digest per operation. Node24.24.0 shared host, no exclusive cores. Wall and process CPU time include Fetch rendering and the exact byte/hash sink. No server-throughput claim.

| Comparison | Disabled wall / CPU | Enabled wall / CPU |
| --- | ---: | ---: |
| A/A independent baseline installs | +11.6% / -1.6% | -16.0% / -21.7% |
| Final A/B, old first | -0.2% / -9.5% | -9.9% / -9.9% |
| Final B/A, candidate first (normalized old→new) | -5.5% / +3.7% | +30.0% / +30.8% |

Changes in median time; negative is less time. An earlier implementation (archive SHA-256 6c9a740de0a3405c3be29c92e4b5c816539e5a2aad50cf2882c1debfc856d9a1) used getOwnPropertyNames on the fallback props object without the key-length guard; [preliminary A/B](preliminary-ab.json) and [reverse](preliminary-ba.json) varied, motivating the smaller own-enumerable scan. The final [A/A](aa.json), [A/B](final-ab.json) and [reverse](final-ba.json) timings also vary substantially. A possible opt-in cost remains, with no stable estimate; the default-off path is source-unchanged apart from loading the slightly larger optional module. This correctness fix is not a speed optimization. The receipts include end-of-batch heap and cumulative process RSS (not isolated allocation/peak memory).

Strict210 tests pass on Node18.20.8 and24.24.0; existing presence/accessor tests remain, new positive/refusal/unknown-duplicate and earlier-plugin checks pass. Packed TS5.4.5/5.9.3, NodeNext/Bundler, classic/automatic/development JSX tested through the actual consumer, including the new uppercase/prefix/zero typed controls with unchanged HTML. The previous native HTTP/2 receipt is byte-identical; [paused 50,000-row worker](paused-report.json) confirms exact 5,037,842 bytes, 50,002 chunks, prior digest d7bf048d4a5c347d7d8e8358a0b58b5f5a033efee8111e0b98972c21a851124e, one normal release and no source read-ahead during pauses. Both existing pinned Docs0.39.2 site mounts pass 17 HTML files,767 local links/assets,352 fragments and31 raw GET/HEAD comparisons each. No app, Lume.js, generator, dependency or deployment change.

## Reproduce

Pack exact 0.9.0 baseline 12c1417d05c716e1843423c65fb717b98d73492c and final 0.9.1 candidate in separate temporary consumer directories. Baseline archive SHA-256 dd09272238651affde04d056afc9d3b95a32dd551775313e8f91cf5227f7c278, 77,346 bytes; final SHA-256 5b8f448d486f070265cefb1e64838ab0490f2a4551e7be7ddaa4caea56fa0a80, 77,850 bytes. Same55 package paths, only a11y.js, package.json, API guide and changelog contents differ. Install Playwright/core1.64.1 and Preact11.3.0/SSR6.8.4 into a separate tools directory.

```sh
node bench/tabindex-diagnostics/check.mjs /path/to/baseline/node_modules/lume-ssr /path/to/tools /path/to/chrome-headless-shell baseline
node bench/tabindex-diagnostics/check.mjs /path/to/candidate/node_modules/lume-ssr /path/to/tools /path/to/chrome-headless-shell candidate
node --expose-gc bench/tabindex-diagnostics/measure.mjs /path/to/base /path/to/another-base
node --expose-gc bench/tabindex-diagnostics/measure.mjs /path/to/base /path/to/candidate
node --expose-gc bench/tabindex-diagnostics/measure.mjs /path/to/candidate /path/to/base
```

The comparison covers this Chromium release and tested native buttons, not all accessibility semantics, browsers, assistive technologies or app-specific focus policies.
