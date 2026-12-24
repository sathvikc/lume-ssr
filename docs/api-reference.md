# API reference

Plain JavaScript can call `h` directly. See the [standalone example](../examples/standalone.mjs).
JSX syntax requires a transform. See [trust boundaries](../SECURITY.md) before
passing data to the renderer.

| Goal | Function |
| --- | --- |
| Create an element | `h()` |
| Produce HTML for a file or response | `renderToString()` |
| Build a full HTML page | `renderDocument()` |
| Return a Fetch response | `htmlResponse()` |
| Send slow sections separately | `renderToStream()` with `Suspense` |
| Embed JSON for browser code | `serializeState()` |

## JSX setup

### Automatic runtime (recommended)

No pragma comments needed. Configure your build tool once:

```jsonc
// tsconfig.json / jsconfig.json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "lume-ssr"
  }
}
```

```javascript
// vite.config.js
export default {
  esbuild: { jsx: 'automatic', jsxImportSource: 'lume-ssr' }
};
```

Some transforms use a named `createElement` import from `lume-ssr` for a
`key` after spread props, as in `<Row {...fields} key={id} />`. That
compiler fallback delegates to `h` after removing the key. Intrinsic
rendering omits key from HTML. A direct `h` call may forward key in
component props, but the automatic runtime ignores its separate key
argument. Rendering does not need keys; use an ordinary named prop for
data the component needs.

### Classic pragma

```javascript
/** @jsx h */
/** @jsxFrag Fragment */
import { h, Fragment } from 'lume-ssr';
```

Import the factory as a named binding (from `lume-ssr` or `lume-ssr/jsx`)
and configure the matching factory and fragment names. TypeScript resolves
classic JSX types from `h.JSX` rather than an ambient global namespace.

### Components with children

With either transform, JSX accepts one child or a list for the standard
`Component` type. The function receives a flat array with null, undefined
and boolean entries removed. Promises remain in the array until rendered.
Calling the function directly bypasses this step.

```tsx
import type { Component } from 'lume-ssr';

const Panel: Component<{ title: string }> = ({ title, children = [] }) =>
    <section><h2>{title}</h2>{children.map(c => <div>{c}</div>)}</section>;

const example = <Panel title="Stock"><p>Tea &amp; coffee</p></Panel>;
```

### Using more than one JSX provider

lume-ssr no longer declares a global `JSX` namespace. If your application
previously used its global `JSX.Element`, import the type explicitly
(`import type { Element } from 'lume-ssr'`). Alternatively use
`h.JSX.Element` with a named factory import, or import the automatic
runtime's namespace (`import type { JSX as LumeJSX } from 'lume-ssr/jsx-runtime'`).

In an automatic-JSX TypeScript project, separate modules can select their
own provider with a file-level directive, for example:

```tsx
/** @jsxImportSource lume-ssr */
import { renderToString } from 'lume-ssr';
export const html = await renderToString(<p>Hello</p>);
```

Keep each JSX tree and its return values with the chosen provider. This
supports coexisting type declarations; it does not make other providers'
component or virtual-node values valid lume-ssr children. For classic JSX,
use the named `h` factory shown above rather than relying on a global type
fallback.

---

Import the functions below from `lume-ssr`. For existing consumers,
`lume-ssr/jsx`, `lume-ssr/render` and `lume-ssr/utils` expose the corresponding
helpers with type declarations. `lume-ssr/jsx-runtime` and
`lume-ssr/jsx-dev-runtime` support the automatic JSX transforms.

## `h(type, props, ...children)`

Create an HTML element or call a component.

- `type`: HTML tag name (string) or component function.
- `props`: Object containing attributes/props.
- `children`: Child elements.

When called without positional children, `h` reads an own `props.children`
value. This also applies to classic JSX spreads. Positional children take
precedence even when the sole child is `undefined`.

HTML tags return a `SafeString`, or a `Promise<SafeString>` when async.
Function components return their own result. Prefer returning elements so they
compose the same way as roots and children. Void elements and elements using
nonempty `dangerouslySetInnerHTML.__html` ignore their children. The renderer
observes discarded native promises without waiting for them or calling lazy
thenables' methods. This does not cancel application work. Avoid starting
work for ignored children. Components and trusted plugins remain responsible
for application work they discard themselves; exotic promises with custom
species hooks are also application-owned.

Security behavior:
- String children and attribute values are HTML-escaped.
- Attribute names containing characters that could break out of the tag
  (whitespace, quotes, `=`, `>`, `/`) are dropped. Alpine/Vue-style names
  (`@click`, `:class`, `x-on:click.prevent`) are allowed.
- Invalid tag names throw.
- Choose attributes yourself and validate interpreted values such as URLs,
  CSS and event code. An iframe's [`srcdoc`](https://html.spec.whatwg.org/multipage/iframe-embed-object.html#attr-iframe-srcdoc)
  is a separate HTML document. The browser decodes the outer attribute
  before parsing that document, so only supply trusted HTML there.

Attribute handling:
- `className` → `class`, `htmlFor` → `for`.
- `style` accepts an object (`{ backgroundColor: 'red' }` → `background-color: red`).
  Both `WebkitLineClamp` and `webkitLineClamp` produce `-webkit-line-clamp`.
  You can also write dashed CSS names directly.
  Custom property names such as `--accentColor` keep their original casing.
- Boolean props use bare attributes (`disabled`) when true, and are omitted
  when false, with these HTML and ARIA keyword exceptions:
  - `aria-*`, `draggable`, `spellcheck`, `contenteditable`: `"true"` / `"false"`.
  - `translate`: `"yes"` / `"no"`. For example, `h('code', { translate: false }, command)`
    marks a command as not translatable.
  - `autocorrect`: `"on"` / `"off"`. Use `false` to override an inherited on state
    in browsers that support this attribute; it does not turn off autocomplete.
  String values remain literal. Pass `null` or `undefined` to omit a prop
  and allow the native default or inheritance.
- Tag and ordinary attribute case is preserved (SVG `<feGaussianBlur>`,
  `viewBox` work). HTML event prefixes and boolean ARIA/enumerated
  attribute names are recognized ASCII case-insensitively.
- Non-string `on*` props are dropped regardless of ASCII letter case.
  String values render as classic lowercase `onclick="..."` attributes;
  their code must be application-controlled.

### Inline SVG and MathML

Use native markup names such as `stroke-width`, `viewBox` and
`linearGradient`. The HTML parser assigns namespaces. This renderer does
not infer attribute value types from the surrounding namespace or map
React-specific SVG names. For keyword attributes such as MathML
`displaystyle` and SVG `preserveAlpha`, pass literal strings
(`"true"` or `"false"`), not JSX booleans. Do not treat escaped SVG
markup as sanitized SVG; names, URLs and interpreted values remain
application-controlled. See the
[inline report example](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/foreign-content/README.md).

### Text in special HTML elements

For normal rendered children of HTML `textarea`, `pre` and `listing`, the
renderer inserts a compensating LF if the rendered content starts with a
literal CR or LF. The HTML parser ignores its first LF, and normalizes CR/CRLF
to LF. This keeps ordinary leading line breaks in the parsed value.
Explicit `dangerouslySetInnerHTML` and trusted whole-element markup retain
byte-level control and are not compensated.

String children of `script` and `style` are still HTML-escaped. The HTML
parser does not decode character references inside these bodies, so escaped
text need not be equivalent JavaScript or CSS. Use external scripts or styles,
or `raw()` only around audited, fixed code you control (never interpolated
input). Use `serializeState` for JSON data. The application must ensure that
trusted raw-text code cannot close its enclosing element.

## `Fragment`

Render children without a wrapper. Pass data here for escaped text at the root.

## `renderChildren(children)`

Join an array using child semantics. Strings escape, rendered elements pass
through, and booleans, null and undefined disappear. Nested arrays and
promises retain input order. Returns a string for synchronous children. If any child is asynchronous, it returns a promise. A rejected child rejects the result.

## `renderToString(component, props)`

Convert a component or element to an HTML string. Plain strings are **trusted HTML**
here, including array entries, resolved values and component results. The
same applies to `renderToStream` and `htmlResponse`. Use
`h(Fragment, null, text)` to render untrusted text.

- `component`: Component function, JSX element, or array of elements.
- `props`: Props object, required for a typed component with required props.
  Omit it only if the component accepts an empty object.
- **Returns**: `string` (if sync) or `Promise<string>` (if async) — just `await` it.

### Direct calls in TypeScript

Annotate the component's props once; direct rendering calls and JSX both
check the declared shape. For example:

```ts
const Ticket = ({ id }: { id: number }) => h('p', null, id);
const html = await renderToString(Ticket, { id: 42 });
const response = htmlResponse(Ticket, { props: { id: 42 } });
// renderToString(Ticket) and h(Ticket, { id: '42' }) are type errors.
```

The direct render helpers pass props unchanged (or `{}` when omitted). They do not create a children array. A component that requires
children needs them in those props. In contrast, `h`, `createElement`
and the JSX runtimes always supply a normalized children array. Direct factory calls require a children array type such as `Child[]`, not a scalar. Check narrower element types or tuple lengths inside the component. Direct factories cannot prove the number or
content of children after flattening/filtering. JSX syntax retains its
existing child checks and does not change that runtime contract. The compiler fallback `createElement` removes the key before calling the component. Use a normal named prop for required identifiers; a required `key` prop is not accepted. An entire-parameter default containing required
fields is not a substitute for passing those fields: the renderer passes
an empty object rather than undefined.

A union of possible component functions needs props valid for each function,
or narrow to the selected component first. Explicit props type arguments to
the render helpers remain supported.
For generic or overloaded components, prefer a specialized wrapper if
relationships between props must be inferred together (TypeScript's
`Parameters` exposes the generic bound or last overload). Pre-rendered
strings, SafeString, arrays, promises and unknown non-component data
remain supported. Unknown or any values lose static guarantees; this
does not validate trusted HTML at runtime. TypeScript 5.4 or newer is
required by these declarations; the runtime does not require TypeScript.

## `renderToStream(component, props?, options?)`

Return a web stream of HTML bytes (`ReadableStream<Uint8Array>`). Consume it with
`new Response(stream)` on tested Fetch runtimes (Node, Deno, Bun), or
`Readable.fromWeb(stream)` on Node. See [runtime portability](portability.md).
Pass a component **function** so `Suspense` boundaries can register with the render.

### Node HTTP streaming

For a Node HTTP handler with a `Page` component, handle both synchronous
render errors and rejected streams. A bare `.pipe(res)` leaves source
errors unhandled and can terminate the server.

```javascript
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { renderToStream } from 'lume-ssr';

export async function sendPage(req, res) {
    try {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        const stream = renderToStream(Page, { url: req.url });
        await pipeline(Readable.fromWeb(stream), res);
    } catch (error) {
        console.error('Page delivery failed', error);
        if (res.destroyed) return;
        if (res.headersSent) res.destroy();
        else res.writeHead(500).end('Rendering failed');
    }
}
```

Node's [pipeline](https://nodejs.org/api/stream.html#streampipelinesource-transforms-destination-callback)
tears down the streams on failure or disconnect. The socket may already
be closed when the catch block runs. Await `renderToString` before
sending a response if you need a reliable error status. To stop your
own work on disconnect, also give it an application signal.

## `Suspense`

Show temporary content while a slow component loads. In progressive streaming, the browser receives the fallback first, then an inline script replaces it with the finished HTML.

```jsx
<Suspense fallback={<p>Loading…</p>} onError={(err) => <p>Failed</p>}>
  <SlowComponent />
</Suspense>
```

- Inside `renderToString` (or with fully sync children) it is transparent —
  content renders in place.
- Without `onError`, a failed registered progressive boundary keeps its
  fallback and the error is logged when read. A buffered or otherwise
  unregistered boundary instead propagates rejection.
- The fallback must be synchronous. An `onError` result is rendered like a child.
  Return an element for markup. Strings are escaped.
- Boundaries register only during synchronous root evaluation. After an
  `await`, they resolve in place. The shell waits for all work outside boundaries.
- Inline swap scripts bypass element plugins. The temporary div must be
  valid in its parent and be in the ordinary live document DOM. Do not
  use it directly inside a table, row, select, SVG or an authored inert
  `<template>`. Use the buffered path for these positions or a script-free page.
- Reserve `data-lume-boundary`, `data-lume-chunk` and `window.$lume`
  for the renderer. Use one progressive stream per document. Insert each
  marker once, unchanged; reusing the same emitted boundary errors the body.
  A nested result waits until its marker is sent. A failed parent can therefore
  finish without waiting for hidden children. Swapping a fallback retires
  boundaries still active inside it.
- To buffer a subtree inside a stream, pass a function to `renderToString`;
  markup you evaluated earlier may have registered on the outer stream. The
  result is trusted serialized HTML, not an element. The recipe below keeps
  the explicit trust boundary when using it as a child.

### Stream policy

Neither buffered rendering nor progressive Suspense automatically streams rows from an async iterator in order. For a finite cursor whose rows should arrive in order without script
swaps, see the [ordered report recipe](../examples/ordered-report/README.md).
It composes renderToString per row with a pull-controlled Web Stream and
explicit application cancellation.

`renderToStream(Page, props, { progressive: false })` (or
`htmlResponse(Page, { props, progressive: false })`) disables progressive
boundary registration for the component function. Suspense becomes
transparent; the output is one fully resolved chunk, with no renderer-generated
scripts or markers. User-authored HTML and scripts remain as authored. A
rejected boundary without a recovery rejects the buffered body rather than
leaving a fallback. To decide the HTTP status before sending headers, await
`renderToString` first.

Use this path for `script-src 'none'`, disabled JavaScript, or when the
temporary div would be misplaced or removed by the HTML parser (including
table rows, select options and SVG). A browser may move or drop invalid
markers even if scripts are allowed. An authored `<template>` has inert
contents that are not swap destinations in the live document: put resolved
HTML there with buffered rendering if it will be cloned later.

For a mixed page, buffer a restricted subtree and suspend its *whole* valid
flow container. The conversion to `raw` below only trusts HTML produced by
the escaping renderer, never an input string:

```js
import { h, raw, renderToString, htmlResponse, Suspense } from 'lume-ssr';

function Inventory({ items }) {
    const table = Promise.resolve(renderToString(() =>
        h('table', null, h('tbody', null,
            items.map(async item => h('tr', null, h('td', null, await item)))
        ))
    )).then(raw);
    return h('main', null,
        h('h1', null, 'Inventory'),
        h(Suspense, { fallback: h('p', null, 'Loading inventory') }, table)
    );
}

const response = htmlResponse(Inventory, { props: { items: ['A&B', Promise.resolve('<Seasonal>')] } });
```

The heading and valid fallback arrive first; the entire table follows with
its rows already resolved. Use buffered rendering for the complete page
when scripts cannot execute.

For a nonce-based CSP, pass the fresh server-generated nonce directly:
`htmlResponse(Page, { props, nonce, headers: { 'content-security-policy':
"script-src 'nonce-" + nonce + "'" } })`. Every generated swap script gets
the escaped nonce attribute. Generate a new unpredictable CSP nonce for each
response and choose matching policy headers; the renderer neither creates a
nonce nor changes CSP. Never derive the nonce or header from untrusted input.
Pass the same request nonce to any of your own scripts separately. A missing
or wrong nonce still leaves fallbacks under nonce-restricted CSP. A nonce
does not authorize scripts under `script-src 'none'` or make restricted
HTML contexts valid. If styles are also prohibited, the temporary div's
inline display style may be blocked; use buffering when its layout matters.

### Stream lifecycle

`options.signal` accepts an AbortSignal. The same option goes directly on
`htmlResponse` init. The renderer never adds props to the component.

```js
export function handle(req) {
    const { signal } = req;
    return htmlResponse(Stock, { signal, props: { signal } });
}

async function Stock({ signal }) {
    const response = await fetch('https://example.org/stock', { signal });
    return h('p', null, await response.text());
}
```

- **Start and failure.** The component function runs immediately. A synchronous
  throw there still throws to the caller. A rejected root or a throwing or
  rejected boundary recovery errors the body. Already sent headers and bytes
  cannot be recalled. Buffer first if HTTP status depends on success.
- **Stop.** A pre-aborted signal skips the component function. Abort errors
  outstanding and future reads with `signal.reason`. Use `await reader.cancel()`
  to close quietly, or `await response.body.cancel()` on an unlocked body.
  Releasing a lock leaves the stream live. Arrange for your server adapter
  to forward disconnects. Reader cancellation cannot abort a caller's signal.
  For a pre-aborted signal, invalid stream options or an unused Suspense
  fallback, cleanup observes native promises without starting lazy thenables
  or reading skipped array getters.
  Already started promises, components and async handlers can keep running.
- **Demand.** Read to completion or cancel. The source waits for a read before
  encoding each chunk, invoking a registered progressive boundary's
  recovery or logging its visible error. One read can start several async
  recoveries so a slow one cannot block siblings. A Suspense outside that
  registration window, including a root buffered stream or a nested
  `renderToString` call, follows the normal promise handling:
  its `onError` can start before a read or after cancellation or abort.
  Pass an application signal and check it in the handler when recovery
  work must stop; the renderer only controls its own output and registered
  progressive recoveries. Eager component work and resolved strings can
  still take space proportional to the whole render. There is no byte or
  concurrency limit. Adapters, tees and clients may buffer further.
- **Isolation.** Pass request data as props or closures. Register stateless
  plugins at startup. Nested streams start their own marker sequence. Calling
  the buffered renderer with a function suspends registration for that call.

## `htmlResponse(component, init?)`

Return a Fetch `Response` with `text/html; charset=utf-8`
headers for Fetch-based handlers. Tested directly on Node, Deno and Bun; see
[runtime portability](portability.md). Streams Suspense boundaries
by default. `init` accepts everything `ResponseInit` does, plus `props`,
[`signal`](#stream-lifecycle), [`progressive` and `nonce`](#stream-policy).

```javascript
export default {
  fetch: (req) => htmlResponse(Page, { props: { url: req.url } })
};
```

Response metadata is validated before the renderer starts the component.
The status must be 200–599, and `statusText` must be empty or a valid
[HTTP reason phrase](https://www.rfc-editor.org/rfc/rfc9112.html#section-4). A
status of 204, 205 or 304 cannot contain HTML; use
`new Response(null, { status, headers })` instead. For HEAD, return a
bodyless response with the appropriate GET representation headers before
calling the renderer. The router owns method handling and cache policy.
See the [Hono integration example](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/fetch-hono/README.md).

## `use(plugin)` / `unuse(name)`

Register a plugin to inspect or change HTML elements during rendering. Returns an unregister function. See
[plugins and integrations](extending.md) for the full contract and recipes.

```javascript
use({
  name: 'images',
  element(tag, props) {
    if (tag === 'img') return { props: { loading: 'lazy', ...props } };
  }
});
```

Use trusted plugins only. They run globally before validation and escaping.
Pass request-specific values through component props.

## `enableA11yWarnings(handler?)` / `disableA11yWarnings()`

Enable optional accessibility warnings during rendering. Checks include:
`<img>` without `alt`, `<iframe>` without `title`, `<html>` without `lang`,
`<a>` without `href`, positive `tabindex`, and click handlers on
non-interactive `<div>`/`<span>`.

```javascript
import { enableA11yWarnings } from 'lume-ssr';
if (process.env.NODE_ENV !== 'production') enableA11yWarnings();
```

## `renderArray(items, renderFn)`

Joins callback results in input order. Return a string of trusted HTML,
a SafeString, or a promise of either. The result is synchronous for empty
and fully synchronous arrays. Otherwise await it. A synchronous throw before
the first async result propagates immediately. Later throws reject the result.
To compose a list as children, prefer `items.map(item => <Row item={item} />)`.
A final string passed as a child escapes again.

- `items`: Array of data items.
- `renderFn`: Function to render each item.

## `serializeState(state, options)`

Embed data as JSON in a page using a `<script type="application/json">` tag. Escapes `<` inside the JSON payload, so values containing
`</script>` cannot break out of the tag.

```javascript
serializeState({ count: 1 });
// <script type="application/json" id="__lume_state__">{"count":1}</script>

serializeState(data, { id: 'my-state' });
```

Undefined state serializes to null. Top-level functions, symbols and values
whose toJSON returns undefined throw a TypeError. Native JSON errors such as
cyclic values propagate. Read the data using standard DOM APIs.

```javascript
const state = JSON.parse(document.getElementById('__lume_state__').textContent);
```

## `renderDocument(options)`

Create a complete HTML document with a doctype, charset and viewport meta tags.

- `options`: Object with `head`, `body`, `scripts`, `lang` (default `en`), and optional `htmlAttrs` and `bodyAttrs`.
- `lang` is escaped. Both attribute maps use the usual element attribute rules; `lang` is always set by the separate option, not by `htmlAttrs`. `head`, `body` and `scripts` accept trusted HTML strings,
  SafeStrings, nested arrays of markup and promises of those values. Arrays are
  joined in input order without separators. The result is a string for synchronous
  slots and a Promise of a string otherwise. A rejected slot rejects the document.
  If an array getter throws after an earlier item has started asynchronous
  rendering in that list, the result rejects with the getter error.

For a localized layout with a theme, add ordinary HTML attributes:

```js
const page = await renderDocument({
    lang: 'ar',
    htmlAttrs: { dir: 'rtl', 'data-theme': 'dark' },
    bodyAttrs: { class: 'docs' },
    head: h('title', null, 'دليل'),
    body: h('main', null, 'مرحبا')
});
```

Combine shared and page-specific head entries without manually joining or
awaiting them:

```js
const page = await renderDocument({
    head: [
        h('title', null, pageTitle),
        sharedHead, // array of already rendered tags
        h(PageMetadata, { id }) // may return a promise
    ],
    body: [h(Header, null), h(Page, { id }), h(Footer, null)]
});
```

The built-in charset and viewport remain first. The renderer does not
deduplicate or hoist metadata; choose the title, canonical URL and other
singleton entries in your application. Slot strings remain trusted HTML;
use elements for untrusted data. A custom viewport still requires a custom
document shell.

Choose attribute names and interpreted values (such as inline styles and
events) in application code, just as with `h()`. The helper does not run
element plugins for its document shell. If you need a different viewport,
doctype or head structure, compose the whole document with `h()` and prepend
the doctype yourself.

## `formatAttributes(props)` and `formatStyle(style)`

Return serialized attributes (including leading spaces) and serialized CSS for
a quoted style attribute, respectively. Both style keys and values are
HTML-encoded. Applications must control CSS and URL policy.

## `raw(str)`

Marks a string as trusted HTML so it bypasses escaping. Only use with HTML you
control — never with user input.

```javascript
h('div', null, raw('<strong>Fixed markup</strong>'))
```

`dangerouslySetInnerHTML={{ __html: ... }}` is also supported for familiarity.

## `escapeHtml(str)`

Escapes `&`, `<`, `>`, `"`, `'`. `SafeString` values pass through unescaped. Non-string values are returned unchanged.

## `SafeString`

A wrapper for HTML that is already rendered or explicitly trusted.
