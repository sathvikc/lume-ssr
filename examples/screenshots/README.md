# See the examples

These are real local Chrome captures, not mockups. The data is fictional. The original eight captures use Lume SSR 0.3.8; the native dialog and sandboxed report use 0.9.2. All use Chrome for Testing 156.0.8078.4 at device scale 1.

## Native confirmation

Open the actual modal with Enter, edit the form and confirm a normal POST without application JavaScript. The receipt shows the submitted fields; nothing is saved.

![Native review modal with edited quantity, delivery and note](images/dialog-review-open.png)

[See the submitted receipt](images/dialog-review-receipt.png)

[Run the native dialog example](../dialog-review/README.md).

## Sandboxed report

The report's own HTML and SVG are visible in an ordinary sandboxed iframe. Its short label contains literal angle brackets, not another element.

![Sandboxed stock preview with a literal Tea and coffee label, teal SVG bar and stock count 8](images/srcdoc-report.png)

[Run the nested report example](../srcdoc-report/README.md).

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

### Reproduce the native dialog and report

Use the 0.9.2 archive (SHA-256 `8e3777b2408476c0ad8be5b8d7e534c26816260284fb1b4e07539fbaef8bf466`) and the source files in this checkout. The [separate capture manifest](native-manifest.json) records the exact source-file hashes and route, viewport and verified state for each of the three images; the original manifest is unchanged. The 390 × 600 dialog and 390 × 380 receipt are narrow Chromium viewports, not physical phone captures. The report viewport is 680 × 350.

```sh
checkout="$(pwd)"
work="$(mktemp -d)"
archive="$work/$(npm pack --ignore-scripts --pack-destination "$work" --silent)"
npm install --prefix "$work/tools" --ignore-scripts typescript@5.9.3 playwright-core@1.64.1
mkdir "$work/consumer"
cd "$work/consumer"
npm init -y
npm pkg set type=module
npm install --ignore-scripts "$archive"
for example in dialog-review srcdoc-report; do
    mkdir "$example"
    cp "$checkout/examples/$example/"{view.tsx,server.mjs} "$example/"
    (cd "$example" && node "$work/tools/node_modules/typescript/bin/tsc" --strict --target ES2022         --module NodeNext --moduleResolution NodeNext --jsx react-jsx --jsxImportSource lume-ssr view.tsx)
done
node "$checkout/scripts/capture-native-examples.mjs" "$PWD" "$work/tools/node_modules/playwright-core/index.mjs"     /absolute/path/chrome-headless-shell "$archive" "$checkout/examples/screenshots/images"
```

The capture uses the official Chrome for Testing 156.0.8078.4 headless shell with its sandbox enabled. It asserts the named modal in Chromium's accessibility tree, actual native POST, report's SVG namespace and geometry, empty iframe sandbox and no page scripts, and blocks external network requests. Browser test evaluation is via Playwright, not injected application JavaScript. The three PNGs are direct captures; no UI styling was added for the screenshot. Images and capture tooling remain outside the npm package.
