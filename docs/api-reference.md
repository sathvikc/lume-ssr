# API Reference

Plain JavaScript can call `h` directly. See the [standalone example](../examples/standalone.mjs).
JSX syntax requires a transform. See [trust boundaries](../SECURITY.md) before
passing data to the renderer.

## JSX Setup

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

### Classic pragma

```javascript
/** @jsx h */
/** @jsxFrag Fragment */
import { h, Fragment } from 'lume-ssr';
```

---

## `h(type, props, ...children)`

JSX pragma function.

- `type`: HTML tag name (string) or component function.
- `props`: Object containing attributes/props.
- `children`: Child elements.

HTML tags return a `SafeString`, or a `Promise<SafeString>` when async.
Function components return their own result. Prefer returning elements so they
compose the same way as roots and children.

Security behavior:
- String children and attribute values are HTML-escaped.
- Attribute names containing characters that could break out of the tag
  (whitespace, quotes, `=`, `>`, `/`) are dropped. Alpine/Vue-style names
  (`@click`, `:class`, `x-on:click.prevent`) are allowed.
- Invalid tag names throw.

Attribute handling:
- `className` → `class`, `htmlFor` → `for`.
- `style` accepts an object (`{ backgroundColor: 'red' }` → `background-color: red`).
- Boolean props render as bare attributes (`disabled`), except `aria-*` and the
  enumerated attributes `draggable` / `spellcheck` / `contenteditable`, which
  render explicit `"true"` / `"false"` values as the HTML spec requires.
- Tag and attribute case is preserved (SVG `<feGaussianBlur>`, `viewBox` work).
- Function-valued `on*` props are dropped (strings render as classic
  `onclick="..."` attributes).

## `Fragment`

Render children without a wrapper. Pass data here for escaped text at the root.

## `renderChildren(children)`

Join an array using child semantics. Strings escape, rendered elements pass
through, and booleans, null and undefined disappear. Nested arrays and
promises retain input order. Returns a string until async work is encountered,
then a Promise of a string. A rejected child rejects the result.

## `renderToString(component, props)`

Renders a component to an HTML string. Plain strings are **trusted HTML**
here, including array entries, resolved values and component results. The
same applies to `renderToStream` and `htmlResponse`. Use
`h(Fragment, null, text)` to render untrusted text.

- `component`: Component function, JSX element, or array of elements.
- `props`: Props object (optional, used when `component` is a function).
- **Returns**: `string` (if sync) or `Promise<string>` (if async) — just `await` it.

## `renderToStream(component, props?, options?)`

Renders to a web-standard `ReadableStream<Uint8Array>` — works with
`new Response(stream)` (Workers, Deno, Bun) and `Readable.fromWeb(stream)`
(Node). Pass a component **function** so `Suspense` boundaries can register
with the render:

```javascript
import { renderToStream, Suspense } from 'lume-ssr';

app.get('/', (req, res) => {
  const stream = renderToStream(() => <Page />);
  Readable.fromWeb(stream).pipe(res);
});
```

## `Suspense`

Streams a fallback immediately; the resolved content follows as it becomes
ready (out-of-order streaming, no client runtime beyond a tiny inline swap
script).

```jsx
<Suspense fallback={<p>Loading…</p>} onError={(err) => <p>Failed</p>}>
  <SlowComponent />
</Suspense>
```

- Inside `renderToString` (or with fully sync children) it is transparent —
  content renders in place.
- Without `onError`, a failed boundary keeps its fallback and the error is
  logged.
- The fallback must be synchronous. An `onError` result is rendered like a child.
  Return an element for markup. Strings are escaped.
- Boundaries register only during synchronous root evaluation. After an
  `await`, they resolve in place. The shell waits for all work outside boundaries.
- Inline swap scripts bypass element plugins. A temporary div must be valid
  in its parent. Under strict CSP or inside rows, prefer `renderToString`.
- Reserve `data-lume-boundary`, `data-lume-chunk` and `window.$lume`
  for the renderer. Use one progressive stream per document. Insert each
  marker once, unchanged. A nested result waits until its marker is sent.
  A failed parent can therefore finish without waiting for hidden children.
  Swapping a fallback also retires any boundaries still active inside it.
- To buffer a subtree inside a stream, call `renderToString(() => <Panel />)`.
  An already evaluated `<Panel />` may have registered on the outer stream.
  Remember that the returned string is serialized HTML.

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
  Already started promises, components and async handlers can keep running.
- **Demand.** Read to completion or cancel. The source waits for a read before
  encoding each chunk, invoking recovery or logging a visible boundary error.
  One read can start several async recoveries so a slow one cannot block
  siblings. Eager component work and resolved strings can still take space
  proportional to the whole render. There is no byte or concurrency limit.
  Adapters, tees and clients may buffer further.
- **Isolation.** Pass request data as props or closures. Register stateless
  plugins at startup. Nested streams start their own marker sequence. Calling
  the buffered renderer with a function suspends registration for that call.

## `htmlResponse(component, init?)`

Renders into a web-standard `Response` with `text/html; charset=utf-8`
headers — one line on Workers, Deno, Bun, Hono. Streams Suspense boundaries
automatically. `init` accepts everything `ResponseInit` does, plus `props`
and [`signal`](#stream-lifecycle).

```javascript
export default {
  fetch: (req) => htmlResponse(Page, { props: { url: req.url } })
};
```

## `use(plugin)` / `unuse(name)`

Register an element plugin — inspect or transform every HTML element at
render time. Returns an unregister function. See
[docs/extending.md](extending.md) for the full contract and recipes.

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

Opt-in render-time accessibility checks (zero cost when disabled). Warns on:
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

Serializes state into a `<script type="application/json">` tag for client-side
hydration. Escapes `<` inside the JSON payload, so values containing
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

Creates a full HTML document structure with doctype, charset and viewport meta tags.

- `options`: Object with `head`, `body`, `scripts`, `lang`.
- `lang` is escaped. `head`, `body` and `scripts` accept trusted HTML strings,
  SafeStrings and promises of either. The result is a string for synchronous
  slots and a Promise of a string otherwise. A rejected slot rejects the document.

## `formatAttributes(props)` and `formatStyle(style)`

Return serialized attributes (including leading spaces) and serialized CSS for
a quoted style attribute, respectively. Both style keys and values are
HTML-encoded. Applications must control CSS and URL policy.

## `raw(str)`

Marks a string as trusted HTML so it bypasses escaping. Only use with HTML you
control — never with user input.

```javascript
<div>{raw(markdownHtml)}</div>
```

`dangerouslySetInnerHTML={{ __html: ... }}` is also supported for familiarity.

## `escapeHtml(str)`

Escapes `&`, `<`, `>`, `"`, `'`. `SafeString` values pass through unescaped.

## `SafeString`

Wrapper class marking a string as already-rendered HTML.
