# Click-handler warnings should not change markup

The opt-in warning already suggests using a native button for a click handler on div or span. HTML tag and attribute names are ASCII case-insensitive; the renderer already normalizes inline event attribute names and emits only string values. Correct that existing rule, not the accessible-name algorithm or the renderer.

References: [HTML syntax](https://html.spec.whatwg.org/multipage/syntax.html#attributes-2), [event handler content attributes](https://html.spec.whatwg.org/multipage/webappapis.html#event-handler-content-attributes), [HTML-AAM button mapping](https://www.w3.org/TR/html-aam-1.0/#el-button). Duplicate attributes are invalid HTML; the tests check browser recovery (first emitted attribute), not an authoring recommendation.

## Observed

Frozen 33 cases across synchronous, resolved and ordered rendering with warnings on and off. Actual installed baseline0.10.0 versus final0.10.1, Node18.20.8/24.24.0, sandboxed Chrome156.0.8078.4 driven by Playwright1.64.1 on Node24 (the driver requires Node20+). The observer serves the HTML generated on the tested runtime after asserting exact equality with its own output. The corpus is parsed with JavaScript disabled and script-src none; hostile-looking handler markup does not execute.

| Per rendering path | Baseline | Candidate |
| --- | ---: | ---: |
| Expected warning cases | 14 | 14 |
| Missed warnings | 7 | 0 |
| False warnings | 3 | 0 |
| Additional getter reads when enabled | 3 | 0 |
| Changed parsed onclick values when enabled | 2 | 0 |

The lowercase and camel-case controls still warn, including empty/whitespace strings. Uppercase/mixed HTML names now warn too. Inherited/non-enumerable, function, object, boolean, number, null, undefined and invalid Unicode lookalike names are not emitted and do not warn. A non-string first duplicate does not hide a later emitted string; an empty first emitted string remains the first browser attribute. Accessor values are unknown, including an unknown first duplicate: do not pre-read them or guess. The self-contained ordinary descriptor tests preserve the first serialized value and never coerce dropped event objects. The existing plugin key enumeration is reused; a benign forwarding Proxy confirms one serializer enumeration with warnings off and the existing two with warnings enabled. Arbitrary Proxy traps, mutations during warning callbacks and later plugin transformations remain outside this claim.

The baseline enabled rendering removes one real onclick and adds another because stateful getters are read before normal serialization; candidate enabled and disabled all produce the exact same 1,634-byte fragment as baseline disabled (SHA-256 `321cd2853e4bfda2cadb53ebc2cbb667b6d17f505c21db3e5d50dd1b450a7c18`). Both host receipts have identical evidence apart from host version. The native and renderer listener controls are separate fixed local snippets permitted to execute, never the hostile corpus. Both expose the actual Chromium AX button role/name Action, native Tab focus reaches the button, Enter activates it, and a pointer click activates the div. This is a local heuristic, not a label, role, keyboard, URL, CSP or accessibility audit. A div with an authored button role still prompts a check; the rule cannot infer the application's other handlers.

[Baseline Node18](baseline18.json), [baseline Node24](baseline24.json), [candidate Node18](candidate18.json), [candidate Node24](candidate24.json). Each records all six DOM/output traces and two native listening controls. The final receipts reproduce byte-for-byte.

## Reproduce

Use exact baseline commit `26f04623b5125a6feb3841e00f41a1f96f169e43` and final0.10.1 in separate packed consumers. Install Playwright Core1.64.1 in a separate tools directory; use Node24 for the observer and the desired Node executable for the renderer.

```sh
node bench/click-diagnostics/check.mjs /absolute/path/to/consumer/node_modules/lume-ssr /absolute/path/to/tools /absolute/path/to/chrome-headless-shell /absolute/path/to/node baseline
# Repeat using the candidate consumer and candidate as the last argument.
```

The baseline archive is 80,073B SHA-256 `e8a66feffab16de1b49163a351f9a8edce8fec9513a2f1f39c392ef410ce3bcb`. Final0.10.1 is 80,399B SHA-256 `d82048e112e5cfcf7171015772d033ee96add7d1e2b955523a43c6c744ef36ca`. Exactly the same 55 package paths; only a11y.js, package.json, API guide and changelog differ. Optional module size 3,900→4,485B raw, 1,519→1,640B gzip -n. No new dependency, browser code, type or serializer change.

## Cost and regression checks

The existing five-route inventory fixture (index, filtered and hostile-looking query, two forms) produces the same 6,661 bytes and SHA-256 `c9b13ed1971d47da181708792d06299c293638387ce37e79c7a1abc8ecc0207d` per operation. It does not exercise an actual inline click handler, but measures the cost of inspecting ordinary div/span props while warnings are enabled. Six alternating pairs per fresh process, 500 operations per sample, 100 warmups, GC requested outside each sample; wall and process CPU include the exact byte/hash sink. Independent baseline installations (A/A) and reversed candidate order are controls. Shared cloud host, no exclusive cores.

| Host and comparison | Disabled wall / CPU | Enabled wall / CPU |
| --- | ---: | ---: |
| Node18 A/A | −3.6% / −4.1% | +12.4% / +14.6% |
| Node18 A/B | +1.0% / −2.2% | −9.0% / −1.2% |
| Node18 B/A | −31.0% / −25.4% | −19.1% / −18.8% |
| Node24 A/A | +9.0% / −5.0% | −9.9% / −5.1% |
| Node24 A/B | −15.1% / −17.0% | −6.2% / −9.6% |
| Node24 B/A | −20.0% / −15.7% | +11.5% / +12.2% |

Changes in median time (negative is less time); B/A is normalized baseline→candidate. The unchanged default path also varies, and the enabled Node24 result reverses sign. No stable cost estimate, speed or memory claim; receipts include end-of-batch heap and cumulative RSS, not isolated allocation or peak memory. Reproduce with `node --expose-gc bench/tabindex-diagnostics/measure.mjs /absolute/path/to/first-consumer /absolute/path/to/second-consumer`. Raw [Node18 A/A](cost18-aa.json), [A/B](cost18-ab.json), [B/A](cost18-ba.json); [Node24 A/A](cost24-aa.json), [A/B](cost24-ab.json), [B/A](cost24-ba.json).

Strict221 tests on both Node versions; actual packed TypeScript5.4.5/5.9.3 checks (six exports, NodeNext/Bundler, classic/automatic/development JSX and Node18/24 consumer output). Historical native HTTP/2 receipt byte-identical and paused 50,000-row report exact 5,037,842B, 50,002 chunks, previous digest `d7bf048d4a5c347d7d8e8358a0b58b5f5a033efee8111e0b98972c21a851124e`, one release. Pinned Lume Docs0.44.0 root and subpath builds each check17 HTML files,779 local links/assets,361 fragments,34 GET+HEAD comparisons and404. No app, generator, browser runtime or publication change.
