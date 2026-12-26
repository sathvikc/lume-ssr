# JSX children contract and trust audit

**Decision:** Fix JSX managed attributes so they reflect the existing component factory, not the component's direct-call signature. No change to rendering, root trust, escaping, providers, plugins, streaming, runtime dependencies or client code. A separate strict-root rendering API would duplicate the existing Fragment child-encoding recipe for ordinary untrusted text. Do not call the renderer a sanitizer or a static XSS detector.

## Reproduced adopter failure

A migration from a JSX provider that keeps scalar children can compile and then crash in Lume because Lume supplies a normalized array. At the same time, an ordinary array component can need an unnecessary wrapper around one valid text child.

Actual installed 0.6.0 and 0.6.1, TypeScript 5.9.3:

| Probe | 0.6.0 type check | 0.6.1 type check | Actual renderer (both) |
| --- | --- | --- | --- |
| children: string, one text child | Accepts | Rejects | Throws: children.trim is not a function |
| children?: string, zero children | Accepts | Rejects | Throws: children?.trim is not a function |
| children: string[], one text child | Rejects | Accepts | `<p>hello</p>` |
| Direct render with scalar props | Accepts | Accepts | `<p>hello</p>` |

[Exact diagnostic and runtime receipt](probe-evidence.txt) deliberately emits invalid code only for the local before/after demonstration. The new check is not runtime enforcement: it prevents these mistakes in typed JSX, while JS, any, casts and intentionally forced emission can still bypass it. Existing valid components continue to render identically. A scalar component may use an ordinary named prop or receive a compatible array type. Required props and narrow member/tuple restrictions remain; dynamically flattened or filtered inputs still need validation inside a narrow component.

The fix shares the existing factory compatibility check. For ordinary arrays, the JSX input type also accepts one compatible non-array member. Nested arrays are flattened, not delivered as a single member. A mutable member array must be assignable to the declared type before that adaptation; thus required fixed and variadic tuples are not widened just because their length is numeric.

Independent review also tested the public Component annotation, whose declared array type intersects Child[]. Inferring an array member from that intersection rejected valid single text children in both compiler versions. The corrected indexed access takes the actual intersected member, rather than inferring a wider Child. The [annotated diagnostic probe](annotated-probe.tsx) and [before/after receipt](annotated-probe-evidence.txt) show TS2745/TS2747 before the correction and successful compilation in both TypeScript 5.4.5 and 5.9.3 afterward. Packed fixture coverage includes required/optional mutable/readonly Component arrays, single members and spread, mismatches, fixed and variadic tuples, nested arrays and broad children.

[Preact's JSX API](https://preactjs.com/guide/v11/api-reference/#tochildarray) documents that children may be a scalar. Actual Preact11.3.0 + preact-render-to-string6.8.4 renders the scalar component as `<p>hello</p>`. The [LibraryManagedAttributes mechanism](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-3-0.html#support-for-defaultprops-in-jsx) lets each JSX provider express its own prop transformations. This is provider-local typing, not a global change or a claim of drop-in component compatibility.

## Existing trust model, no new API

Actual installed Preact escaped an ordinary text child containing `<img src=x>` and `&copy;`. Kita5.0.3 emitted the raw child by default and encoded it when its safe prop was used; its [own setup documentation](https://html.kitajs.org/guide/getting-started) and installed README instruct developers to use safe and the kita-html check static checker. See the [actual comparator](comparators.mjs) and [receipt](comparator-evidence.txt). These are different contracts. They do not establish that any renderer makes arbitrary URL, CSS, event code, raw HTML or script contexts safe.

[Installed Lume trust fixture](trust.mjs) exercises the documented Fragment recipe at string, array, buffered/progressive stream and Fetch response roots; sequence yields already use child encoding. Nine local outputs match an independently escaped 134-byte reference, including nested promise strings and explicit trusted markup. A full document has the expected title and literal text, with only intentional markup. A trusted plugin's ordinary children/attributes escape, explicitly trusted plugin markup passes through. Legacy plain-root strings and interpreted URL/srcdoc values remain unchanged and are **not** served to the browser. Controlled rendering errors reject, pre-aborted work does not start, unread sequence cancellation does not acquire the source, and registered recovery text is escaped. Real sandboxed Chrome156.0.8078.4 with JavaScript disabled, CSP script-src none and parse5 verify exact text and no injected image, script or handler nodes. [Receipt](trust-evidence.json). Not a sanitizer, formal security proof, static XSS checker, or claim about arbitrary application inputs.

The same standards-only principle is reflected in [OWASP's context-sensitive encoding guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html): normal HTML text encoding cannot replace validation for interpreted contexts.

## Reproduce

Pack the baseline branch tip 4a1ba45bad48ca07f1ddae4762004778d3ffd828 (0.6.0) and 0.6.1 separately, then install each tarball into an empty ESM project. Baseline pack SHA256 2b166b86d4ea878e7e55362fb0201b5dc2916bc377de601aa5555d89fafdd750; candidate pack SHA256 13d8362fa3e99fbcbd3ef36b1ba6603fa1bb5bfb12e98b0c6267948276667297. No runtime source changes.

Copy probe.tsx into each separate consumer. For this intentionally invalid diagnostic only, use the actual TypeScript5.9.3 compiler:

```sh
tsc --strict --module NodeNext --moduleResolution NodeNext --target ES2022 --jsx react-jsx --jsxImportSource lume-ssr --noEmitOnError false probe.tsx
node probe.js
```

In actual applications, do not emit invalid TypeScript. The packed regression fixture [jsx-children.tsx](../../scripts/consumer/jsx-children.tsx) checks valid output and expected errors without running invalid JSX, with automatic production, development and classic transforms and both NodeNext and Bundler resolution. Run scripts/check-package.mjs with TypeScript5.4.5 or5.9.3 and pass a Node18.20.8 binary as an optional second argument.

For the browser trust fixture use a separate tools directory with parse5@8.0.0, playwright@1.64.1, and official Chrome for Testing headless shell 156.0.8078.4:

```sh
node --unhandled-rejections=strict bench/jsx-children-contract/trust.mjs /absolute/candidate /absolute/tools /absolute/chrome-headless-shell
```

The 201 existing strict core tests pass on actual Node18.20.8 and24.24.0. The installed 0.6.0 four-way composition and held cancellation, 50,000-row ordered report/browser and native HTTP/2 receipts reproduce byte-for-byte. No new exported runtime function or dependency is needed.
