# See the examples

These are actual screenshots of local examples running with Lume SSR 0.3.8, Chrome for Testing 156.0.8078.4, device scale 1. The data is fictional.

## Native form

390 × 844, JavaScript enabled. The visitor edits the form while availability loads separately. The second image shows the same fields, values and focus after the status updates.

| Waiting | Ready |
| --- | --- |
| ![Edited form with availability still loading](images/form-pending.png) | ![Same form with availability ready](images/form-complete.png) |

[Run the Express example](../express-http/README.md#keep-editable-controls-outside-a-pending-swap).

## Inventory

800 × 680 search, 390 × 844 validation. JavaScript is disabled. The actual server returns 422 and keeps the submitted quantity when there is insufficient stock.

| Search | Invalid request |
| --- | --- |
| ![Coffee inventory search](images/inventory-search.png) | ![Native field validation response](images/inventory-validation.png) |

[Run the inventory example](../inventory/README.md).

## Ordered report

800 × 440, JavaScript disabled. The capture holds the third row until the first two are visible, then releases it. No client swap script is needed.

![Two rows visible before completion](images/ordered-report-pending.png)

![All four rows and completion note](images/ordered-report-complete.png)

[Run the ordered report](../ordered-report/README.md).

## Lazy cart

760 × 540, JavaScript enabled. Opening the cart loads its data; filtering to gloves does not navigate.

![Opened cart filtered to gloves](images/selective-cart.png)

[Run the selective enhancement example](../selective-enhancement/README.md).

## SVG and MathML

680 × 580, JavaScript disabled. Native SVG and MathML rendered by Chrome, alongside the HTML table.

![Native chart, table and equation](images/svg-mathml.png)

[Run the foreign-content example](../foreign-content/README.md).

## Reproduce

From the repository root, build the Express fixtures against the locally packed renderer:

```sh
tarball="$(npm pack --silent)"
cd examples/express-http
npm ci --ignore-scripts
npm install --no-save --offline --ignore-scripts "../../$tarball"
npm run build
cd ../..
node scripts/capture-examples.mjs /absolute/path/playwright/index.mjs /absolute/path/chrome-headless-shell
```

The script uses Playwright 1.64.1 and a separately supplied [official Chrome executable](https://github.com/sathvikc/lume-docs/tree/4f3298e9fe507486d8da382b5fa39c81ab1e68fb/examples/external-docs/rtl-versions) with its sandbox enabled. It runs the real local HTTP handlers and asserts DOM state before capturing each PNG. [Manifest](manifest.json) records the viewport, checks and file hashes. Fonts and browser or host versions can change pixels. These are local Chromium checks, not physical Safari or accessibility certification.

Screenshots and the capture script are source-only, not part of the npm package.
