# Preview a report in a sandboxed iframe

Use a normal document renderer to build a small, self-contained read-only report, then pass that serialized document to an iframe's `srcdoc` attribute. There are two HTML parsing contexts: the outer attribute and the inner document. Escape data in the report first; the iframe's attribute serializer handles the second layer.

![Sandboxed stock report showing Tea and coffee with literal angle brackets, a teal SVG bar and an HTML table with count 8](../screenshots/images/srcdoc-report.png)

Actual local Chrome capture with page JavaScript disabled. The readable `/preview` route uses the same JSX as the escaping stress test. [Run it](#try-the-fixture).


```tsx
import { renderDocument } from 'lume-ssr';

async function ReportPreview({ name }: { name: string }) {
    const document = await renderDocument({
        head: <title>Stock report</title>,
        body: <main><h1>{name}</h1><p>8 items available</p></main>
    });
    return <iframe title="Stock preview" sandbox="" srcdoc={document} />;
}
```

Do not call `escapeHtml` on the already rendered document before passing it to `srcdoc`, and do not pass raw user-supplied markup as `srcdoc`. The renderer encodes the attribute but the browser decodes it before parsing the nested document. A trusted, application-authored JSX report with data in ordinary text and quoted attributes is the intended input. An empty `sandbox` attribute opts into the browser's restrictions; do not add `allow-same-origin` or `allow-scripts` casually. Sandbox and CSP are not sanitizers. They do not make untrusted markup suitable content, and allowed navigation, URLs and resource requests still need application policy. This example has no external resources, no storage or forms, and no application scripts. For a larger report or one requiring its own URL, serve an ordinary report page instead.

The [HTML Standard's iframe example](https://html.spec.whatwg.org/multipage/iframe-embed-object.html#attr-iframe-srcdoc) describes the two layers of escaping and the [sandbox attribute](https://html.spec.whatwg.org/multipage/iframe-embed-object.html#attr-iframe-sandbox). The [foreign-content rules](https://html.spec.whatwg.org/multipage/parsing.html#parsing-main-inforeign) apply inside the nested document as they do in the main document.

## Try the fixture

The [typed view](view.tsx) includes an inline SVG bar, its text/title, and an equivalent native table. The [local HTTP server](server.mjs) serves a short fictional label at /preview and a deliberately markup-looking label on the unchanged /sync, /resolved, /ordered and /progressive verification routes. The progressive variant replaces the entire iframe from normal HTML flow with a nonce-based swap; the no-JavaScript fallback links to the direct report. No inner iframe script is needed.

From the checkout, make a disposable installed consumer (Node 24 for the browser controller; the server also runs on Node 18). The browser path below is the local Chrome for Testing 156.0.8078.4 headless shell.

```sh
checkout="$(pwd)"
tarball="$checkout/$(npm pack --silent)"
demo="$(mktemp -d)"
cd "$demo"
npm init -y
npm pkg set type=module
npm install "$tarball" typescript@5.4.5 typescript59@npm:typescript@5.9.3 \
  preact@11.3.0 preact-render-to-string@6.8.4 playwright-core@1.64.1 node-linux-x64@18.20.8
cp "$checkout"/examples/srcdoc-report/{view.tsx,server.mjs,verify.mjs,typed-check.mjs} .
node node_modules/typescript59/bin/tsc --strict --target ES2022 --module NodeNext \
  --moduleResolution NodeNext --jsx react-jsx --jsxImportSource lume-ssr view.tsx
node --input-type=module -e "import {startServer} from './server.mjs'; console.log((await startServer()).origin+'/preview')"
# In a separate terminal, or after stopping the preview:
node --unhandled-rejections=strict verify.mjs "$demo" "$demo/node_modules/playwright-core/index.mjs" /absolute/path/chrome-headless-shell
node --unhandled-rejections=strict verify.mjs "$demo" "$demo/node_modules/playwright-core/index.mjs" /absolute/path/chrome-headless-shell "$demo/node_modules/node-linux-x64/bin/node"
node typed-check.mjs "$demo" "$demo"
```

The verifier compares a separately written native HTML structure and independently escaped attributes with the same authored JSX compiled for Preact (runtime comparison only). It checks both parse layers, SVG namespace/geometry, exact text and attributes, native sandbox access restrictions, and the outer response's progressive nonce and fallback. Its two test-only negative routes deliberately omit the inner encoding for inert synthetic markup, or omit sandbox: the former introduces a nested `mark` element despite safe outer quoting, and the latter permits the parent to access the nested document. Neither negative is an adoption recipe.

## Results

Actual installed 0.9.1, Node 18.20.8 and 24.24.0 server hosts, Chrome 156.0.8078.4 / Playwright 1.64.1. Each host passed six browser modes, the JS-off keyboard fallback and both negative controls. The inner report retained the exact label (including literal entities, quotes, emoji and closing-tag-looking text), HTML/SVG namespaces and 80-unit bar width; no unexpected node or inner script appeared. The outer-only control parsed an inert nested element, and the unsandboxed control exposed its document to its parent. These are specific browser assertions, not a security certification or broad browser compatibility claim.

| Outer HTTP body | Raw bytes | Offline gzip | Offline Brotli |
| --- | ---: | ---: | ---: |
| Native | 2,109 | 639 | 502 |
| Preact | 2,203 | 641 | 522 |
| Lume sync/resolved/ordered (identical) | 2,463 | 667 | 535 |

All three use the same outer and inner document shells, including the inner viewport. Lume uses conservative escaping in each context; the native outer encoder only escapes ampersands and quotes. This is measured fixture size, not a performance ranking. The progressive body is 2,999 bytes, the fallback arrived before the test released the preview via IPC, and both swap scripts matched the request nonce. The fixture's deliberate hold is not a network latency benchmark. Browser assertions use Playwright's evaluation channel even when page scripts are disabled. All 24 typed compiler/host runs produced the same bytes, and both strict 210-test suites and both complete packed API/typed-consumer checks passed. No runtime change or new dependency was needed.

Receipts: [Node 18](evidence-node18.json), [Node 24](evidence-node24.json), [typed JSX](evidence-types.json). This example is source-only; the packed renderer is unchanged.
