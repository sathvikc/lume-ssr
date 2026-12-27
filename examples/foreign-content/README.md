# A report with inline SVG and MathML

[See actual browser screenshots](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/screenshots/README.md#svg-and-mathml).

Render a chart, table and equation from typed JSX without browser JavaScript or Lume.js. The chart has a name and description, and the table repeats the counts as readable text. The icon is decorative; the equation has a plain-language explanation.

## Run with the local package

From this checkout, pack the package and copy the example into a separate consumer. The two development tools below are only for compiling and checking this example; neither is a dependency of Lume-SSR.

```sh
checkout="$(pwd)"
tarball="$checkout/$(npm pack --silent)"
demo=$(mktemp -d)
cp examples/foreign-content/{view.tsx,streamed.tsx,scoped.tsx,tsconfig.json,verify.mjs} "$demo/"
cd "$demo"
npm init -y
npm pkg set type=module
npm install "$tarball" typescript@5.9.3 parse5@7.3.0
npx tsc
node verify.mjs
node --input-type=module -e "import {page} from './build/view.js'; console.log(await page())" > report.html
```

Open `report.html` in a browser or serve `response()` using a Fetch-compatible server. The verifier checks the generated response and parses the HTML with parse5. It checks namespaces, attribute values, escaped text, linked description/title IDs, table text and the absence of scripts. It does not test visual rendering or screen-reader behavior.

## What the rendered page shows

The verified output has a “Daily report” heading, an SVG chart and the following table:

| Status | Count |
| --- | --- |
| Open &amp; ready | 8 |
| Closed &lt;review&gt; | 5 |

The MathML formula displays 8 divided by 13. Open the generated `report.html` in a browser to see the chart and equation together.

## Markup and safety

Lume-SSR writes HTML, not a namespace-aware virtual DOM. The browser's HTML parser chooses the SVG and MathML namespaces, including the HTML inside `foreignObject`. Use native attribute names, such as `viewBox`, `stroke-width` and `stop-color`, rather than expecting React-specific prop mappings. For foreign-content attributes that require literal keywords (e.g. MathML `displaystyle` and SVG `preserveAlpha`), pass strings `"true"` or `"false"`, not generic JSX booleans. In Lume the latter are normally present/absent HTML attributes; they are not a complete SVG or MathML value conversion system.

Keep SVG tags, paths, URL references, CSS and attributes under application control. Escape dynamic labels as children, not raw markup; the renderer is not a sanitizer for arbitrary SVG or MathML. For native SVG or MathML children, buffer the subtree or suspend the whole chart/equation from an ordinary HTML container. An HTML integration point, such as an actual HTML div inside SVG `foreignObject`, can host normal flow markup.

## Stream structured content

Keep the table row, list item and other structural parents stable. Put the boundary **inside** a table cell or list item, or around the entire paragraph/chart from a section. Do not put one directly in a paragraph, table row, list or native SVG/MathML element.

```tsx
<tr><td>Stock</td><td>
    <Suspense fallback={<span>Waiting</span>}>{loadStock()}</Suspense>
</td></tr>
```

The temporary div cannot be a row or a piece of text inside a paragraph. In a browser, a direct paragraph swap can move the result outside the paragraph; a direct MathML swap can produce an HTML element instead of a MathML node. Even a direct list swap that looks correct at the end has an invalid temporary list child.

The [typed dashboard](streamed.tsx) demonstrates stable cell/list parents, complete chart/equation swaps and HTML integration points. It uses fictional data and no client library. To verify it, after the setup above, copy the repository's browser check into the installed consumer and supply a local Playwright and Chrome:

```sh
cp "$checkout/scripts/check-stream.mjs" "$demo/"
node --unhandled-rejections=strict check-stream.mjs /absolute/path/playwright/index.mjs /absolute/path/chrome-headless-shell "$demo/build/streamed.js"
```

The check compares the final parsed DOM (including namespaces) with resolved and script-free HTML. It also verifies intermediate states and blocked scripts. This is a local browser test, not a claim about all foreign-content integration points or assistive technology.

References: [HTML foreign content and integration points](https://html.spec.whatwg.org/multipage/parsing.html#parsing-main-inforeign), [SVG names and descriptions](https://www.w3.org/TR/SVG2/struct.html), [MathML Core displaystyle](https://www.w3.org/TR/mathml-core/#the-displaystyle-and-scriptlevel-attributes), [SVG preserveAlpha](https://www.w3.org/TR/filter-effects-1/#element-attrdef-feconvolvematrix-preservealpha).

## Reuse SVG components without ID collisions

Two inline SVGs share the document's ID space. If both define `id="paint"`, even the second chart's `fill="url(#paint)"` can use the first chart's gradient. The same problem affects clip paths, filters, `use href`, and accessible names and descriptions.

Give each occurrence a stable unique ID prefix from its parent. Use it for both IDs and references:

```tsx
function Icon({ scope }: { scope: string }) {
    const id = scope + '-shape';
    return <svg viewBox="0 0 16 16" aria-hidden="true">
        <defs><rect id={id} width={16} height={16} /></defs>
        <use href={'#' + id} />
    </svg>;
}

// Each occurrence needs its own prefix, even for the same data.
const icons = <>
    <Icon scope="header-help" />
    <Icon scope="footer-help" />
</>;
```

Use application-controlled simple identifier strings, not arbitrary user input in URL/CSS values. The renderer does not generate or rewrite IDs. No global counter is needed.

The [repeated chart fixture](scoped.tsx) uses two different bar widths and colors. These are unedited real Chromium captures of its native HTML and SVG:

| Duplicate IDs (wrong west chart) | Unique IDs (correct west chart) |
| --- | --- |
| ![Both charts incorrectly use east's red, green and short bar](images/scoped-duplicate.png) | ![West now has blue, purple and wider bars](images/scoped-fixed.png) |

The duplicate version's west chart resolves its gradient, clip path, filter, use, title and description to east. Its use width is 30 instead of 80; the computed accessible name is wrong. Unique prefixes produce the intended west chart and distinct names. Its rendered geometry and sampled colors agree in the no-JavaScript static and resolved-stream pages. When a nonce-protected progressive response finishes west before east, west stays correct and the final DOM, IDs and sampled pixels match the resolved page. No requirement for browser-side ID generation.

After the installed-consumer setup above:

```sh
npm install --save-dev playwright@1.64.1 pngjs@7.0.0
cp "$checkout/examples/foreign-content/verify-scoped.mjs" .
node verify-scoped.mjs /absolute/path/chrome-headless-shell
# Optional second argument: output directory for the two real PNG captures.
```

The [verified official Chrome setup](https://github.com/sathvikc/lume-docs/tree/4f3298e9fe507486d8da382b5fa39c81ab1e68fb/examples/external-docs/rtl-versions) uses a sandboxed Chrome for Testing 156.0.8078.4. [Evidence](scoped-evidence.json) records actual DOM reference targets, namespaces, use geometry and four RGB samples per chart. The images are 624 × 417, device scale 1, captured within main at 640 × 720 viewport. No claim about every browser or assistive technology.

References: [SVG document structure and use](https://www.w3.org/TR/SVG2/struct.html), [SVG URL references](https://www.w3.org/TR/SVG2/linking.html), [HTML ID uniqueness](https://html.spec.whatwg.org/multipage/dom.html#the-id-attribute).

For a read-only report inside a sandboxed iframe, see the [nested report example](../srcdoc-report/README.md). It demonstrates two HTML parsing contexts without adding a renderer API or treating SVG as sanitized markup.
