# Accessibility warnings for dynamic attributes

The optional a11y checker warned when a property was missing from an object, not when its value was absent from the emitted HTML. For example, a component that passes `alt={record.description}` can have a present property whose undefined value is omitted by the serializer. The warning was incorrectly suppressed. The same happened with iframe title and anchor href, and uppercase HTML names caused additional diagnostic mistakes.

The corrected checker follows the ordinary serializer's own enumerable data properties, treats null, undefined and false as absent, and compares HTML names case-insensitively for these three checks. It deliberately does not call attribute accessors before serialization; their values are unknown. Empty-string alt remains a valid decorative image control. A href-less anchor may be an intentional placeholder (see [WHATWG](https://html.spec.whatwg.org/multipage/text-level-semantics.html#the-a-element)); the checker continues to flag it as a heuristic. WAI describes [decorative image alternatives](https://www.w3.org/WAI/tutorials/images/decorative/) and [frame title labeling](https://www.w3.org/WAI/WCAG22/Techniques/html/H64). These warnings do not establish WCAG conformance, label quality, valid URLs or keyboard/screen-reader usability for arbitrary applications.

## Reproduce

From the checkout:

```sh
consumer="$(mktemp -d)"
npm pack --pack-destination "$consumer"
cp scripts/consumer/a11y-attributes.tsx bench/a11y-attributes/verify.mjs "$consumer/"
cd "$consumer"
npm init -y
npm pkg set type=module
npm install --ignore-scripts --no-audit --no-fund --save-exact ./lume-ssr-0.7.1.tgz typescript@5.9.3 parse5@8.0.0 playwright@1.64.1
npx tsc --strict --module NodeNext --target ES2022 --jsx react-jsx --jsxImportSource lume-ssr a11y-attributes.tsx
node verify.mjs /absolute/path/to/chrome-headless-shell
```

For the historical baseline, use the actual 0.7.0 archive from commit `5e2cc8a149c14b837e6cd7f1015df5b87c823b56` (SHA256 `163be612666e202a35b6dc229440340c34742ece40a5516f56a59ac2c1168737`) with the same fixture and pass an additional `baseline` argument to verify.mjs. No user data or remote endpoints are involved; the local server serves a synthetic SVG, iframe and report.

## Observed

The [baseline](before.json) missed all 14 truly absent attributes and produced three false warnings for present uppercase attributes. The [candidate](after.json) has no mismatch across the 20 cases. Both produce the exact same 1,673-byte HTML document (SHA256 `2395d60457fd76725e6167724fbe3e87fc1eedf3c9f3bf0b2eddeb417ca8800c`). The parse5 tree and real sandboxed Chrome 156.0.8078.4 DOM agree. Native tab traversal skips all href-less placeholders and visits both real links. Chromium's actual accessibility tree exposes both named links and named images and reports the button pressed state as false and checkbox checked state as mixed.

With JavaScript disabled and script-src none, Enter opens native details and popover controls, Escape dismisses the popover, and the SVG remains aria-hidden. These controls already worked; no widget behavior or emitted markup changed. The fix only affects an explicitly enabled warning plugin. Core regressions ensure an accessor is read just once by serialization and earlier element-plugin prop transformations are observed. Later plugin changes, custom markup, inaccessible labels, namespace-specific semantics and actual assistive technology behavior remain out of scope.
