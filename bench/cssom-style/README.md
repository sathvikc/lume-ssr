# CSSOM-style objects: cssFloat

The native CSS object model defines the legacy `cssFloat` alias for the `float` CSS declaration (see [CSSOM](https://drafts.csswg.org/cssom/#dom-cssstyleproperties-cssfloat)). A shared style object using that spelling worked in browser-side CSSOM but the 0.7.1 serializer generated `css-float`, which Chrome did not recognize. 0.7.2 resolves just the exact alias when serializing a style object. Prefer `float` for new declarations and literal dashed names for other browser-specific properties.

The fixture uses a real typed reusable card with a 240px frame and 60px badge. It compares the same object through JSX and h, a literal property and string, and an independent test-harness CSSOM assignment. It also checks both declaration orders when the alias and literal name coexist: the last valid declaration wins as in ordinary CSS. No CSS-name dictionary, sanitizer, CSSOM object conversion, unit inference or client runtime is added.

## Reproduce

From the checkout:

```sh
consumer="$(mktemp -d)"
npm pack --pack-destination "$consumer"
cp scripts/consumer/cssom-style.tsx bench/cssom-style/verify.mjs "$consumer/"
cd "$consumer"
npm init -y
npm pkg set type=module
npm install --ignore-scripts --no-audit --no-fund --save-exact ./lume-ssr-0.7.2.tgz typescript@5.9.3 playwright@1.64.1
npx tsc --strict --module NodeNext --target ES2022 --jsx react-jsx --jsxImportSource lume-ssr cssom-style.tsx
node verify.mjs /absolute/path/to/chrome-headless-shell
```

For the baseline, use the installed 0.7.1 archive from `bfe45a8a1c92310c17666ffca401fd06078dc5bb` (SHA256 `995d27b4f110980acf5ffb815024a053a258d612c21c232904602ca8cde31c0c`), use the same fixture and pass an additional `baseline` argument to verify.mjs.

## Observed

Actual sandboxed Chrome 156.0.8078.4 / Playwright 1.64.1, Node24.24.0, local HTTP with JavaScript disabled and a style-permitting CSP. The [baseline](before.json) right-aligned alias badge computed float none, x=0; the native literal and explicit CSSOM assignment computed right, x=180. The [candidate](after.json) matches the native right and left values for JSX and factory objects and the correct duplicate-declaration order. Only five occurrences of `css-float: ` change to `float: ` in the complete HTML (2,497→2,477 bytes); buffered and both resolved/ordered Fetch paths agree.

Previously supported WebKit 2-line clamp still measures 40px. The case-sensitive theme properties, unitless opacity and explicit length/margin controls are unchanged. Numeric width is not automatically given px and the browser ignores the invalid declaration. Null/undefined are not accepted typed style values; the deliberate JavaScript-only utility control still serializes their string values. Omit optional keys when forming an object. The public camelToKebab helper, custom property names, escaped invalid keys/values and literal style strings retain their prior behavior. The browser is still responsible for parsing CSS; applications must validate interpreted CSS, including URLs. No universal browser, styling, security or performance claim.

## Paired ordinary-style performance control

Run the existing table comparison and the separate 24-card ordinary-style workload against installed baseline and candidate packages. The style workload deliberately excludes the new alias and requires exact output bytes; ten alternating 3,000-page pairs plus an A/A control measure local noise.

```sh
node bench/index.js --compare /absolute/baseline/node_modules/lume-ssr/src/index.js
node bench/cssom-style/compare.mjs /absolute/baseline /absolute/candidate
```

The existing table workload's paired median was 4,777.5→4,842.5 pages/s; the 7,047-byte style-heavy workload's paired median time change was +1.64%, versus A/A −4.64%. These are small local differences within observed noise, not evidence of a general speed improvement or performance equivalence on other workloads. [Table output](table-compare.txt) and [style pairs](style-compare.json).
