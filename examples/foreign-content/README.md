# A report with inline SVG and MathML

[See actual browser screenshots](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/screenshots/README.md#svg-and-mathml).

Render a chart, table and equation from typed JSX without browser JavaScript or Lume.js. The chart has a name and description, and the table repeats the counts as readable text. The icon is decorative; the equation has a plain-language explanation.

## Run with the local package

From this checkout, pack the package and copy the example into a separate consumer. The two development tools below are only for compiling and checking this example; neither is a dependency of Lume-SSR.

```sh
tarball="$(pwd)/$(npm pack --silent)"
demo=$(mktemp -d)
cp examples/foreign-content/{view.tsx,tsconfig.json,verify.mjs} "$demo/"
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

Keep SVG tags, paths, URL references, CSS and attributes under application control. Escape dynamic labels as children, not raw markup; the renderer is not a sanitizer for arbitrary SVG or MathML. If an asynchronous component belongs inside foreign content, buffer it with `progressive: false` rather than placing progressive swap markers inside that markup.

References: [HTML foreign content and integration points](https://html.spec.whatwg.org/multipage/parsing.html#parsing-main-inforeign), [SVG names and descriptions](https://www.w3.org/TR/SVG2/struct.html), [MathML Core displaystyle](https://www.w3.org/TR/mathml-core/#the-displaystyle-and-scriptlevel-attributes), [SVG preserveAlpha](https://www.w3.org/TR/filter-effects-1/#element-attrdef-feconvolvematrix-preservealpha).
