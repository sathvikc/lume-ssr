# Native boolean form attributes in typed JSX

The renderer already supports both valid literal spellings of an HTML boolean attribute: an empty string and its canonical name, as defined by [WHATWG HTML](https://html.spec.whatwg.org/multipage/common-microsyntaxes.html#boolean-attributes). In 0.6.2, typed JSX rejected both spellings for the five explicitly declared boolean form attributes. Copying valid native HTML into a TSX form therefore required rewriting them to shorthand booleans. 0.6.3 accepts both canonical lowercase strings as well as the existing booleans. This only changes the declarations. It neither introduces new runtime coercion nor broadens the index signature. Other unlisted native attributes already accept unknown values.

In particular, `checked="false"` is **not** an HTML spelling for false. The browser treats the attribute's presence as true. The typed fields still reject that string, arbitrary other strings, and numbers. For a conditional attribute, pass a boolean: `checked={isChecked}`. Code reading the exported HTMLAttributes fields must handle the two new string forms, including the empty string. This deliberately follows the existing canonical-lowercase native keyword approach, not an exhaustive case-insensitive type grammar or HTML validator.

## Reproduce

From the repository root, prepare an isolated consumer using a packed checkout (the historical comparator is commit `135cbc45ff509833082fe3b6bdc686054d681a7f`):

```sh
consumer="$(mktemp -d)"
npm pack --pack-destination "$consumer"
cp scripts/consumer/native-boolean.tsx bench/native-boolean-attributes/verify.mjs "$consumer/"
cd "$consumer"
npm init -y
npm pkg set type=module
npm install --ignore-scripts --no-audit --no-fund --save-exact ./lume-ssr-0.6.3.tgz typescript@5.9.3 parse5@8.0.0 playwright@1.64.1
npx tsc --strict --module NodeNext --target ES2022 --jsx react-jsx --jsxImportSource lume-ssr native-boolean.tsx
node native-boolean.js
node verify.mjs /absolute/path/to/chrome-headless-shell
```

The complete packed consumer checker also compiles and executes the fixture with classic, automatic and development JSX under NodeNext and Bundler. Repeat with TypeScript 5.4.5 and 5.9.3. For the baseline experiment use the actual 0.6.2 archive (SHA256 `ed545a715915b1e499d48977b1a43083ce16f64fc24d9dc1ae5ddb2b52221fd9`) and the same newer fixture. Allow tsc's default emit on diagnostic for the baseline runtime-only check; normal successful builds need no such workaround.

## Observed

All twelve baseline compiler configurations report ten errors each (two positive spellings for each of five attributes); all twelve corrected configurations compile with the five negative controls still enforced and run on Node 18.20.8 and 24.24.0. See [baseline diagnostics](baseline-evidence.txt) and [candidate verification](candidate-evidence.txt). The emitted literal 674-byte and shorthand 636-byte forms are unchanged between packages. Buffered, resolved Fetch and ordered Fetch outputs agree for the literal form. The parse5 tree agrees between the two spellings after normalizing the strings of present boolean attributes.

The independently launched sandboxed official Chrome for Testing 156.0.8078.4 (Playwright 1.64.1, JavaScript off, CSP script-src none, loopback only) has the same form state for both spellings. Actual button click on the blank required field does not navigate; completing the field and editing the optional field submits identical seven-entry GET requests. Disabled and unchecked fields are omitted, checked and selected values included, readonly text unchanged, entered text and newline-containing textarea data preserved with native CRLF submission normalization. No marker or script elements are parsed. The [browser receipt](browser-evidence.json) is byte-identical across the baseline emitted JS and corrected typed build. This is a native attribute-authoring type correction, not a runtime speed, browser compatibility or security claim.
