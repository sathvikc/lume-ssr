# JSX children and trust-boundary acceptance protocol

The existing renderer supplies a flattened, filtered array to function components, even when JSX syntax has zero or one child. Direct calls to the original component (including renderToString with props) bypass normalization. Existing valid runtime behavior must not change.

Freeze before implementing:

- Show an installed 0.6.0 scalar-only children component with a single JSX text child and an optional scalar-only component with no children both compile, then fail at runtime. A narrow string-array component incorrectly rejects a single text child.
- Correct JSX-managed attributes to reject scalar-only children declarations, accept one compatible child for ordinary arrays including narrow and readonly arrays, preserve tuple checking and required props, and keep broad Child[] and unknown/any/custom-element behavior. Direct render calls remain valid; the direct factory's existing scalar-only rejection remains. No new global JSX declarations or runtime changes.
- Assert both positive and negative cases in strict installed TSX under automatic, development and classic transforms, NodeNext and Bundler resolution. Run valid output under Node18 and Node24. Include native HTML/SVG/custom attrs, async/nested children and explicit key/spread, union props, provider coexistence.
- Audit the existing Fragment recipe at every trusted-root boundary (string, array, document, buffered/progressive response, ordered sequence), intentional raw and plugin boundaries. Parse and show escaped text in a real no-JS local browser. Keep the exact trusted root default and note that source data in URLs, style, raw script/style contexts and srcdoc require separate application validation. No new safety-branded API if it duplicates Fragment.
- Compare actual existing 0.6.0 runtime (all src files identical), 201 strict tests, installed old ordered report/browser and HTTP/2 receipts, packed package, and both documentation mounts. No runtime dependency or claims of sanitization.
