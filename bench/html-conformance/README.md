# Native HTML attribute conformance

Run the probe with an installed renderer and parse5. It verifies the parsed HTML tree, not browser settings, user-agent support, layout or JavaScript execution.

From the repository root:

```sh
consumer="$(mktemp -d)"
npm pack --pack-destination "$consumer"
cp bench/html-conformance/probe.mjs "$consumer/"
cd "$consumer"
npm install --ignore-scripts --no-audit --no-fund --save-exact ./lume-ssr-0.3.6.tgz parse5@8.0.0
node probe.mjs
```

The fixture was run against the actual packed 0.3.5 release first. Its resolved stream matched buffered HTML byte-for-byte; hostile inert Unicode text and quoted attributes survived parsing, the leading textarea newline survived, HTML/SVG/MathML namespaces were correct, and void children were discarded. But the four writing-suggestions values were `[null,null,null,""]` (null means absent). The expected values are `["false","false",null,"true"]`. The [HTML writing-suggestions specification](https://html.spec.whatwg.org/multipage/interaction.html#attr-writingsuggestions) distinguishes absent (inherited/default) from explicit false. With 0.3.6 the same unchanged fixture passes. The parser does not determine whether a particular browser actually provides writing suggestions.

Native keyword strings for [hidden](https://html.spec.whatwg.org/multipage/interaction.html#the-hidden-attribute), [contenteditable](https://html.spec.whatwg.org/multipage/interaction.html#attr-contenteditable), [spellcheck](https://html.spec.whatwg.org/multipage/interaction.html#attr-spellcheck) and [draggable](https://html.spec.whatwg.org/multipage/dnd.html#attr-draggable) already serialized literally in 0.3.5, but a standalone strict TypeScript 5.9.3 JSX fixture rejected seven valid keyword props. The same file compiles with 0.3.6; the packed consumer now covers these cases.

No new runtime or development dependency is needed by the renderer. The probe's parser is installed separately.
