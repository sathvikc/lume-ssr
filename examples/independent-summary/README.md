# Ordered report with an independently slow note

An inventory report can stream rows in order without waiting for an optional supplier note. If that note is a small, read-only, independently navigable document, put a normal iframe in the report's opening shell. The browser can request the note while the report downloads; neither response depends on the other. No page script, swap marker, client runtime or nested renderer stream.

Use this pattern only when a separate document is appropriate. A native frame has its own document title, focus navigation, size and scrolling behavior. The sample labels it and provides a direct link before it, so readers can open the note separately. For a required part of the report, use a single meaningful completion condition instead. If the note belongs in the same DOM, a normal ordered closing callback can await it (after the rows); if several same-document regions need out-of-order replacement, use the existing progressive Suspense mode with its CSP/script/placement rules. Do not insert progressive stream chunks into an ordered sequence or assume a nested stream can be rendered as a child.

## Try it

From the exact checkout, with Node 18+ and TypeScript available, copy the view and server into an isolated ESM consumer of the built npm package:

```sh
checkout="$PWD"
demo="$(mktemp -d)"
tarball="$demo/$(npm pack --ignore-scripts --pack-destination "$demo" --silent)"
cd "$demo"
npm init -y
npm pkg set type=module
npm install "$tarball"
cp "$checkout"/examples/independent-summary/{view.tsx,server.mjs} .
npx --yes --package typescript@5.9.3 tsc --strict --target ES2022 \
  --module NodeNext --moduleResolution NodeNext --jsx react-jsx \
  --jsxImportSource lume-ssr view.tsx
node server.mjs
```

Open the printed loopback URL. This fixture uses 240 fictional inventory rows, delays the first two and the note, and limits retained fixture IDs to 100. There are no external calls, real suppliers, accounts or database. The /native/report/demo page is an independent native HTML/Node stream reference, not another library API.

## Compose with the existing API

In the normal flow, the application owns a finite cursor and a second GET endpoint. The shell contains a complete labelled frame and native link before opening the table. Only fixed document boundaries use raw markup; the dynamic link, frame attributes and rows use normal JSX serialization. The fixed same-origin URL is assembled from a validated fixture ID, not supplied by arbitrary user text.

```js
function report(openRows, noteUrl, signal, headers) {
    return sequenceResponse(openRows, {
        before: async () => raw(open + await renderToString(h(Header, { url: noteUrl })) + table),
        render: Row,
        after: () => raw(close),
        signal, headers
    });
}
```

See [view.tsx](view.tsx) and [server.mjs](server.mjs) for the small runnable example. The frame's src is a real route to a separate HTML document, not srcdoc, which would require its HTML before serializing the opening shell. Both requests have independent response status and cancellation. With JavaScript disabled the report and note still display, and the link works with a keyboard.

The parent policy permits only same-origin frames (`default-src 'none'; frame-src 'self'; script-src 'none'` plus the other explicit directives); the note sets `frame-ancestors 'self'` and both endpoints use no-store. Empty sandbox removes privileges for the embedded document, which does not need scripts or forms. It is not a substitute for authorization or sanitation: validate permissions and resources independently on **both endpoints**, restrict interpreted URLs, and decide whether the note may be embedded or cached. The direct link opens an ordinary top-level document with its own CSP; it is not sandboxed by the previous frame.

The report's completion note means its cursor completed, not that the supplier note succeeded or the browser acknowledged every byte. A failed note can return its own 503 and useful explanation; it must not pretend the report failed. A late report row error after headers cannot change the main status and must not manufacture a successful footer. The Node bridge aborts the relevant controller on interrupted response; real loaders and cursors must cooperate with the signal. A frame navigation is an additional request, not renderer prefetch. Browser networking, adapters/proxies and HTTP/2 scheduling can alter when bytes arrive; the bare renderer's one-next-per-pull behavior is not a packet-level delivery promise.

References: [HTML iframe, src and sandbox](https://html.spec.whatwg.org/multipage/iframe-embed-object.html#the-iframe-element), [WAI technique H64 for iframe titles](https://www.w3.org/WAI/WCAG22/Techniques/html/H64), CSP [frame-src](https://www.w3.org/TR/CSP3/#directive-frame-src) and [frame-ancestors](https://www.w3.org/TR/CSP3/#directive-frame-ancestors).

## Verified behavior

Actual installed0.9.3, Node18.20.8 and24.24.0, sandboxed official Chrome for Testing156.0.8078.4 (Playwright1.64.1). The [Node18 receipt](evidence-node18.json) and [Node24 receipt](evidence-node24.json) agree exactly except host version. Each runs 14 real browser contexts and six direct HTTP cases. Native Node async generator/manual HTML oracle and sequenceResponse both pass.

- For both renderers, page JS off/on and both release orders: the report shell and iframe request arrive while the first row is gated; the note can display before the first row or remain pending until the report completes. One visible row arrives while the second is held; all240 final rows arrive in order with literal markup-looking text, no injected elements/scripts. The link is reachable by Tab. Observed one row operation pending, one normal cursor release.
- In both no-JS cases, an independently failed note returns503 and its visible explanation while the main report reaches its footer. Negative main CSP `frame-src 'none'` blocks the frame request, confirmed with a browser error; the keyboard-operated direct link still navigates and shows the note.
- Closing a real browser context while both tasks are pending results in one cursor return/release, no yielded rows, no pending row, and one aborted note. Separate direct HTTP late-row failure preserves the already-completed note200, committed incomplete report200, no footer, once return/release. Successful HEAD and failing-note HEAD are bodyless with no cursor/note started; POST report is405.
- The bare installed sequenceResponse test sees shell before opening the cursor, one next per demand, no additional read during a paused consumer, then cancellation of a pending next and once release/return.

Actual main bodies have different known route URLs (Lume19,316B, native19,324B); after normalizing those URLs both19,300B and SHA-25611767e8eb3096b78af03a352f16107bb962e8b8c9efe0cb8614ed25a296b7e24. Native note269B, Lume311B due to renderDocument's normal formatting. Offline raw/gzip/Brotli totals of two actual bodies: Lume19,627/3,312/1,553B; native19,593/3,293/1,536B. These are separate body encodings, not compressed wire transfers (the fixture serves identity), request/response header costs excluded. No client JS in either document. No speed, universal network behavior, frame accessibility certification or security isolation guarantee.

To replay, install the pinned Playwright package and Node18 binary in a separate tools directory, use the [verified official Chrome setup](https://github.com/sathvikc/lume-docs/tree/4f3298e9fe507486d8da382b5fa39c81ab1e68fb/examples/external-docs/rtl-versions) and copy worker.mjs and verify.mjs alongside compiled view.js/server.mjs. From that consumer:

```sh
node verify.mjs /absolute/tools/node_modules/playwright-core/index.mjs \
  /absolute/chrome-headless-shell /absolute/path/to/node18
node verify.mjs /absolute/tools/node_modules/playwright-core/index.mjs \
  /absolute/chrome-headless-shell "$(command -v node)"
```

The gate/control IPC exists only in the test worker, not the public loopback routes. The browser archive SHA-256 is c3e50596aef52c58f8fda3c6b3411c33d34c88b177b3ed1c2243359fd3b8ba20 (official Chrome download, checked against the earlier verified archive). The renderer package contains none of these additional example files.

Strict core tests217/217 on both hosts; full installed pack checks TypeScript5.4.5/5.9.3; the actual view's [typed matrix](typed-evidence.json) compiles and runs in24 combinations (classic/automatic/development JSX, NodeNext/Bundler, both compilers/hosts). Previous HTTP/2 receipt byte-identical; paused 50,000-row ordered report retains5,037,842 bytes,50,002 chunks, SHA-256 d7bf048d4a5c347d7d8e8358a0b58b5f5a033efee8111e0b98972c21a851124e, one release. Both pinned Docs0.44.0 site mounts pass17 HTML/775 links-assets/357 fragments/34 GET+HEAD byte checks and404. Fresh package unchanged0.9.3,78,670B SHA-256 b3e374d57a6d5ab6f003e8c80cbc46f2395265bf38976cdd8e8f6f7fa7db7cf4.
