# Native custom element names with ASCII punctuation

An application may have an existing autonomous custom element named `inventory-card_v2` or `inventory-card.v2`. Both can be registered, parsed, upgraded and used as declarative shadow DOM hosts in Chrome. Lume SSR0.8.0 rejects both at h(), even though the native tag and a JSX-compatible renderer work. The existing `inventory-card` control succeeds. The [HTML custom element name rules](https://html.spec.whatwg.org/multipage/custom-elements.html#valid-custom-element-name) require a lowercase ASCII start and hyphen, among other conditions; the latest rules are broader than this renderer's conservative validation.

**Decision:** preserve the existing HTML/SVG tag regex and add only lowercase ASCII hyphenated names containing underscores or dots. The fallback uses a linear character test and separate hyphen check, and accepts no markup delimiters. It applies after trusted element plugins as before. It does not attempt to implement the full latest valid-native-name grammar, validate registration or namespaces, or make untrusted tag selection safe. Existing case-preserving HTML/SVG/MathML tags, attribute validation and escaping remain unchanged. For dots use the factory (JSX dot notation ordinarily denotes member access); underscores work in the ordinary intrinsic JSX syntax. Types already allow string tag names.

## Actual local browser

Installed 0.8.0 baseline and 0.9.0 candidate; Chrome156.0.8078.4, Playwright1.64.1, Node24.24.0. Native manual HTML and independent Preact11.3.0/render-to-string6.8.4 use the same three names, form, light/shadow content and escaped hostile text. All three roots create in the real parser, render the expected literal text, and support native GET form submission with JS disabled. The native registry defines each name after parsing; existing edited input, root and node identity are preserved. This is not a new framework hydration feature.

| Output | Full HTML bytes | Browser result |
| --- | ---: | --- |
| Native manual | 1,382 | Three correctly named roots and native form |
| Preact | 1,349 | Equivalent DOM; formatting differs |
| Lume baseline | — | First two names throw; ordinary hyphenated control succeeds |
| Candidate sync | 1,401 | Complete roots and form |
| Candidate resolved | 1,401 | Byte-identical to sync |
| Candidate ordered | 1,401 | Byte-identical to sync |
| Candidate progressive | 1,881 | Real HTTP gate: 408-byte shell, 1,357-byte late chunk (document wrapper separate) |

The progressive case holds a pending boundary, verifies the fallback before releasing it, then checks real replacement roots and native form. With JavaScript disabled the same route retains its fallback and no live custom elements. The other candidate paths contain no client scripts. The quoted attribute and child text both decode to the original hostile-looking string with no injected image or dialog. Baseline and candidate browser receipts each repeated byte-identically. The browser test proves the conservative accepted subset, not implementation of every valid native name or cross-browser/physical-device behavior.

Security controls: all128 ASCII code points probed through the new branch, lower-case letters/digits/hyphen/underscore/dot accepted; remaining ASCII characters rejected, including whitespace, delimiters and upper-case letters. Also reject nonhyphenated punctuation, mixed-case punctuated names, non-ASCII punctuation and malformed surrogate controls. A 100k-character malformed name is rejected without an ambiguous greedy expression. Nineteen unsupported names tested directly and via plugin replacement. Some rejected names may be permitted by the current browser registry; they remain outside this renderer's intentionally smaller accepted subset.

## Reproduce

Pack the exact baseline 4ab91c0a8e36759724aa82465a03b74c20e24088 and candidate in distinct directories; install each local archive in a disposable consumer. Install the pinned Playwright/core, Preact and render-to-string versions and TS5.4.5, alias typescript59 to TS5.9.3, and node-linux-x64@18.20.8 into a separate tools directory (Node18 binary path in typed.mjs uses Linux x64; adapt for other systems). Run:

```sh
node bench/custom-element-names/check.mjs /path/to/baseline/node_modules/lume-ssr /path/to/tools /path/to/chrome-headless-shell baseline
node bench/custom-element-names/check.mjs /path/to/candidate/node_modules/lume-ssr /path/to/tools /path/to/chrome-headless-shell candidate
node bench/custom-element-names/typed.mjs /path/to/baseline /path/to/candidate /path/to/tools
```

Browser receipts: [baseline](baseline.json), [candidate](candidate.json). The [typed receipt](typed.json) covers both pinned compilers, all six resolution/transform combinations and both Node hosts, per variant: 24 baseline runtime refusals despite successful compilation, 24 candidate render passes. Existing 100-row benchmark installed A/A medians 4,316→4,551.5 pages/s; installed A/B 4,115→4,533; reverse order candidate 4,155.5 versus baseline 3,991.5. Ten alternating batches of 4,000 pages with 500 warmups per batch; shared host, normalized output check, no precise speed claim. [A/A](custom-aa.txt), [A/B](custom-ab.txt), [reverse](custom-ba.txt). Standard tag names do not execute the new punctuation check. The locked comparator benchmark also completed all equivalent normalized HTML checks ([single-run output](custom-competitors.txt)); it is not a ranking claim. The existing HTTP/2 verifier reproduced its committed receipt byte-for-byte, and the real installed [paused 50,000-row report](custom-50k.json) reproduces the prior 5,037,842 bytes, 50,002 chunks, SHA-256 d7bf048d4a5c347d7d8e8358a0b58b5f5a033efee8111e0b98972c21a851124e and one normal release. No change to prior receipt files.

Baseline package SHA256 4d00ba9b4737983985febc8826357e9ca31f93b5868d53ad674337820e9923b4, 77,009 bytes. Final candidate dd09272238651affde04d056afc9d3b95a32dd551775313e8f91cf5227f7c278, 77,346 bytes. Both have the same55 package paths; only jsx.js, package.json, API guide and changelog differ. No new export, type, dependency or package path. All207 strict core tests on Node18.20.8 and24.24.0. Both full installed compiler suites passed TS5.4.5/5.9.3 with NodeNext/Bundler and classic/automatic/development JSX. The exact existing build-only Docs0.39.2 git pin ae55d6d builds and previews both base paths: 17 HTML,765 local links/assets,350 fragments and31 GET/HEAD byte checks each. No release or deployment.
