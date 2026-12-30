# Native Web Components

Render a custom element and its shadow root with normal JSX. The browser displays the card, slots its content and handles the native form without loading a JavaScript component library.

![Two supply request cards with independent controls, one expanded details section and escaped text](screenshot.png)

Actual Chrome capture, 640 × 589 within a 640 × 740 viewport, JavaScript disabled. Both cards reuse the same internal IDs; their styles, labels and form controls belong to separate shadow roots.

```tsx
function Card({ title }: { title: string }) {
    return <request-card>
        <template shadowrootmode="open">
            <link rel="stylesheet" href="/card.css" />
            <h2><slot name="title" /></h2>
            <details><summary>More</summary><slot /></details>
        </template>
        <span slot="title">{title}</span>
        <p>Ships after review.</p>
    </request-card>;
}
```

No special Lume SSR API is needed. The browser creates the root when parsing the page, rather than leaving the template in the light DOM. Put controls and their form inside the same root. Use a named slot for the title and the default slot for other content. Keep CSS, URLs and tag selection application-controlled; dynamic text goes in ordinary JSX children.

## Run it

With Node 18+ and the repository checked out:

```sh
checkout="$PWD"
demo="$(mktemp -d)"
tarball="$demo/$(npm pack --pack-destination "$demo" --silent)"
cp "$checkout"/examples/shadow-dom/{view.tsx,tsconfig.json,server.mjs,verify.mjs,page.css,card.css,upgrade.js} "$demo/"
cd "$demo"
npm init -y
npm pkg set type=module
npm install "$tarball"
npm install --save-dev typescript@5.9.3 playwright@1.64.1
npx tsc -p tsconfig.json
node server.mjs
```

Open the printed local URL. Change the number and submit the native GET form; the receipt simply echoes the selected values. No production writes or server-side validation are implemented by this demo.

- `/resolved`: same HTML, sent after resolving the data.
- `/progressive`: the first card is usable while the second waits; press Enter in the terminal to release it.
- `/enhanced`: edit a number, then press Enter in the terminal to load an optional external module that reads and keeps the existing root.
- `/closed`: a closed root renders but cannot be accessed with `element.shadowRoot`.

Restart the server for a fresh waiting state.

## Keep the existing root

The optional [upgrade module](upgrade.js) binds an input listener using `this.shadowRoot`. Calling `attachShadow({mode: 'open'})` again on the already attached declarative root clears it, including the server-rendered inputs. This is standard browser behavior, not Lume SSR hydration. Closed roots require their own component-specific access path.

A nonce-protected progressive stream can replace an entire card from an ordinary light-DOM container; the tested browser creates the replacement's shadow root. Do not put a Lume Suspense boundary *inside* the declarative template. The current renderer rejects that placement; its document-level swap lookup cannot reach shadow-root internals. If JavaScript is disabled or blocked, the progressive fallback stays in place. Choose resolved mode when the complete content must work without scripts. The static and resolved routes use `script-src 'none'; style-src 'self'`; the progressive route permits only its nonce scripts and additionally permits the renderer's inline marker style. The optional upgrade uses `script-src 'self'`, with no inline scripts.

DSD is an HTML parsing feature; inserting the same text through ordinary `innerHTML` is not equivalent. No polyfill, automatic hydration or Lit component SSR is supplied. Lit's own SSR tools render Lit components and provide their own hydration support.

## Verify

Stop the manual server, then run:

```sh
node --unhandled-rejections=strict verify.mjs /absolute/path/chrome-headless-shell screenshot.png
```

Use the [verified official Chrome setup](https://github.com/sathvikc/lume-docs/tree/4f3298e9fe507486d8da382b5fa39c81ab1e68fb/examples/external-docs/rtl-versions). The [recorded receipt](evidence.json) checks real browser-parsed roots, named/default slots, CSS, form submission, escaped dynamic text, keyboard details, closed-root accessibility tree, delayed upgrade and progressive/blocked responses, as well as buffered byte parity. This is a local Chrome test, not cross-browser or assistive-technology certification.

References: [HTML parser and declarative shadow roots](https://html.spec.whatwg.org/multipage/parsing.html), [MDN: template](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/template), [MDN: attachShadow](https://developer.mozilla.org/en-US/docs/Web/API/Element/attachShadow), [Lit SSR](https://lit.dev/docs/ssr/overview/).
