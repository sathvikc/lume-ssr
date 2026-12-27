# Native English and Arabic form

Render the page in its chosen language, let native HTML handle mixed-direction text, and preserve the direction the browser submits. No client application script or translation library is needed.

![Actual Arabic stock form with right-to-left layout, Arabic number/date, isolated English item and independently aligned text fields](arabic-form.png)

Actual local Chrome capture at 390 × 640 with page JavaScript disabled. The same typed view also renders an English page.

## Language, direction and formatting

Use an application-owned descriptor for each supported locale. Choose `lang` and the document's semantic direction separately; for a known English or Arabic destination link, mark its own language and direction.

```tsx
import { renderDocument } from 'lume-ssr';

const itemName = 'Tea & <قهوة>';
const body = <main>
    <p>الصنف: <bdi>{itemName}</bdi> (<bdi dir="ltr">A-42</bdi>)</p>
    <form method="post" action="/ar/receipt">
        <label for="title">عنوان الطلب</label>
        <input id="title" name="title" dir="auto" dirname="title.dir" required />
        <button type="submit">معاينة الطلب</button>
    </form>
</main>;

const html = await renderDocument({
    lang: 'ar', htmlAttrs: { dir: 'rtl' },
    head: <title>طلب المخزون</title>, body
});
```

When data's direction is unknown, `bdi` isolates it from surrounding text and `dir="auto"` lets the browser choose direction from the field's content. Use explicit direction for known text such as the SKU. Auto is a first-strong-character heuristic, not language detection. Set language metadata for passages whose language is known rather than guessing from the writing direction.

`dirname="title.dir"` adds a separate native submission field, such as `title.dir=rtl`. Validate this untrusted metadata, including cardinality, using only `ltr` or `rtl`. If it is absent (including older clients), use `auto` as the display fallback. Then render the submitted title as ordinary text inside `<bdi dir={titleDir}>{title}</bdi>`, not raw HTML. The same approach works for textarea. Direction describes presentation, not language or permission. Escaping HTML does not detect deceptive Unicode, validate URLs, or sanitize arbitrary markup.

The [typed view](view.tsx) uses the platform's `Intl.NumberFormat` and `Intl.DateTimeFormat` with explicit locales, numbering systems, Gregorian calendar and UTC time zone. The English amount displays 1,234.5 and the Arabic amount ١٬٢٣٤٫٥. The native time element keeps its machine-readable datetime independently of the localized date. Own the translations, numeric inputs and locale selection in the application; ICU data can vary by host. No framework-level localization API is required.

References: [HTML directionality](https://html.spec.whatwg.org/multipage/dom.html#the-dir-attribute), [native direction submission](https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#attr-fe-dirname), [W3C guidance on mixed-direction HTML](https://www.w3.org/International/docs/bp-html-bidi/), [ECMA-402 Intl](https://tc39.es/ecma402/2025/), [WAI language of page](https://www.w3.org/WAI/WCAG22/Understanding/language-of-page.html) and [language of parts](https://www.w3.org/WAI/WCAG22/Understanding/language-of-parts).

## Run the preview

From the checkout with Node 18+:

```sh
checkout="$(pwd)"
work="$(mktemp -d)"
archive="$work/$(npm pack --ignore-scripts --pack-destination "$work" --silent)"
mkdir "$work/demo"
cp "$checkout"/examples/native-locale/{view.tsx,server.mjs} "$work/demo/"
cd "$work/demo"
npm init -y
npm pkg set type=module
npm install --ignore-scripts "$archive"
npm install --save-dev --ignore-scripts typescript@5.9.3
npx tsc --strict --target ES2022 --module NodeNext --moduleResolution NodeNext --jsx react-jsx --jsxImportSource lume-ssr view.tsx
node server.mjs
```

Open the printed /ar/sync address and use the English/Arabic links to switch language. Enter mixed text in both fields and submit the ordinary POST preview. The fixture also has /resolved, /ordered and /progressive under each locale. The progressive status stays outside the editable form, preserving its fields when available. Without JavaScript the fallback remains and the form still works. The names /no-dirname, /fixed and /no-isolation are deliberate teaching controls. The loopback server uses fixed locales and a bounded synthetic form, validates all fields, and performs no writes. It is not production authentication, authorization, CSRF protection or a general-purpose parser.

## Actual results

The native HTML oracle and Preact 11.3.0 / render-to-string 6.8.4 (same authored JSX, runtime-only comparator) agree with Lume SSR 0.9.2 in the parsed DOM and native submission. Each of Node 18.20.8 and 24.24.0 runs 14 browser contexts: two locales times native, Preact, sync, resolved, ordered, and progressive with page JS off/on. Actual Chrome 156 / Playwright 1.64.1, narrow viewport, no external resources. The independent reference HTML is generated by the Node24 browser controller and served unchanged on both hosts; Lume renders on the actual selected server host.

- The Arabic page has RTL root direction and known-language links. Its English-first dynamic label is LTR and isolated; the unisolated span instead inherits RTL and has normal bidi styling. The title and textarea initially orient LTR and RTL, then switch to RTL and LTR as edited, independently of page language. A neutral-only title is LTR in this browser. Localized number/date and machine datetime match the native oracle. Labels identify the real textboxes; Tab and Enter work, and required validation prevents an empty-title submission.
- Each context submits one actual native POST. Browser-generated direction entries are RTL/LTR; the wire has CRLF for textarea line breaks. Escaped mixed Arabic/Latin data, literal markup-looking text, combining mark and emoji return as text, with the intended direction and no injected node or script.
- The omitted-dirname control still orients the fields automatically but sends no direction entries; the receipt uses auto. The fixed-RTL control sends RTL for both fields even with Latin-first note text. Present invalid or duplicate direction fields, including a quote-containing value, return 422. Unknown and extra locale paths return 404.
- Gated progressive responses deliver the fallback before the status with two matching per-request nonce scripts. The same edited note node, focus, field values and direction metadata survive when the status swaps; the JS-off form submits while its fallback remains.

Body size (raw / offline gzip / Brotli bytes, not a speed ranking):

| Mode | English | Arabic |
| --- | ---: | ---: |
| Native | 1,171 / 651 / 447 | 1,268 / 727 / 484 |
| Preact | 1,166 / 649 / 442 | 1,263 / 726 / 483 |
| Lume sync/resolved (byte-identical) | 1,212 / 671 / 458 | 1,309 / 751 / 508 |
| Lume ordered | 1,173 / 652 / 443 | 1,270 / 729 / 485 |

The ordered mode uses explicitly selected native document delimiters, so shell formatting differs. Progressive bodies are 1,730 and 1,854 raw bytes, including the swap scripts. All browser receipts are identical except the actual server Node version; both hosts reproduced the exact screenshot. These are scoped Chromium and native semantic checks, not a cross-browser/assistive-technology or general internationalization certification.

## Reproduce the browser checks

Stop the preview; in the same disposable demo:

```sh
cp "$checkout"/examples/native-locale/{worker.mjs,verify.mjs,typed-check.mjs} .
tools="$(mktemp -d)"
npm install --prefix "$tools" --ignore-scripts typescript@5.4.5 typescript59@npm:typescript@5.9.3 \
  node-linux-x64@18.20.8 playwright-core@1.64.1 preact@11.3.0 preact-render-to-string@6.8.4
node verify.mjs "$tools" "$tools/node_modules/playwright-core/index.mjs" /absolute/path/chrome-headless-shell "$(command -v node)" "$PWD/captures"
node verify.mjs "$tools" "$tools/node_modules/playwright-core/index.mjs" /absolute/path/chrome-headless-shell "$tools/node_modules/node-linux-x64/bin/node" "$PWD/captures18"
node typed-check.mjs "$PWD" "$tools"
```

The verifier uses Node24 for Playwright and launches the actual alternate Node18 server. Use the official Chrome for Testing 156.0.8078.4 headless shell and a suitable Node18 binary on your platform. All 24 strict TS5.4.5/5.9.3, NodeNext/Bundler, classic/automatic/development compiler/host executions produced identical combined locale document bytes. Both strict 212-test suites, prior HTTP/2 receipt and paused 50,000-row output matched. [Node24 receipt](evidence-node24.json), [Node18 receipt](evidence-node18.json), [typed checks](evidence-types.json). Screenshot and tooling are source-only. No runtime, dependencies, package or version change.
