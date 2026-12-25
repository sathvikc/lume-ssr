# Rendering documents

Render HTML strings, arrays and complete documents. See [API overview](api-reference.md).

## `renderToString(component, props)`

Convert a component or element to an HTML string. Plain strings are **trusted HTML** here, including array entries, resolved values and component results. The same applies to `renderToStream` and `htmlResponse`. Use `h(Fragment, null, text)` to render untrusted text.

- `component`: Component function, JSX element, or array of elements.
- `props`: Props object, required for a typed component with required props. Omit it only if the component accepts an empty object.
- **Returns**: `string` (if sync) or `Promise<string>` (if async) — just `await` it.

### Direct calls in TypeScript

Annotate the component's props once; direct rendering calls and JSX both check the declared shape. For example:

```ts
const Ticket = ({ id }: { id: number }) => h('p', null, id);
const html = await renderToString(Ticket, { id: 42 });
const response = htmlResponse(Ticket, { props: { id: 42 } });
// renderToString(Ticket) and h(Ticket, { id: '42' }) are type errors.
```

The direct render helpers pass props unchanged (or `{}` when omitted). They do not create a children array. A component that requires children needs them in those props. In contrast, `h`, `createElement` and the JSX runtimes always supply a normalized children array. Direct factory calls require a children array type such as `Child[]`, not a scalar. Check narrower element types or tuple lengths inside the component. Direct factories cannot prove the number or content of children after flattening/filtering. JSX syntax retains its existing child checks and does not change that runtime contract. The compiler fallback `createElement` removes the key before calling the component. Use a normal named prop for required identifiers; a required `key` prop is not accepted. An entire-parameter default containing required fields is not a substitute for passing those fields: the renderer passes an empty object rather than undefined.

A union of possible component functions needs props valid for each function, or narrow to the selected component first. Explicit props type arguments to the render helpers remain supported. For generic or overloaded components, prefer a specialized wrapper if relationships between props must be inferred together (TypeScript's `Parameters` exposes the generic bound or last overload). Pre-rendered strings, SafeString, arrays, promises and unknown non-component data remain supported. Unknown or any values lose static guarantees; this does not validate trusted HTML at runtime. TypeScript 5.4 or newer is required by these declarations; the runtime does not require TypeScript.

## `renderArray(items, renderFn)`

Joins callback results in input order. Return a string of trusted HTML, a SafeString, or a promise of either. The result is synchronous for empty and fully synchronous arrays. Otherwise await it. A synchronous throw before the first async result propagates immediately. Later throws reject the result. To compose a list as children, prefer `items.map(item => <Row item={item} />)`. A final string passed as a child escapes again.

- `items`: Array of data items.
- `renderFn`: Function to render each item.

## `renderDocument(options)`

Create a complete HTML document with a doctype, charset and viewport meta tags.

- `options`: Object with `head`, `body`, `scripts`, `lang` (default `en`), and optional `htmlAttrs` and `bodyAttrs`.
- `lang` is escaped. Both attribute maps use the usual element attribute rules; `lang` is always set by the separate option, not by `htmlAttrs`. `head`, `body` and `scripts` accept trusted HTML strings, SafeStrings, nested arrays of markup and promises of those values. Arrays are joined in input order without separators. The result is a string for synchronous slots and a Promise of a string otherwise. A rejected slot rejects the document. If an array getter throws after an earlier item has started asynchronous rendering in that list, the result rejects with the getter error.

For a shared typed layout, use `DocumentOptions` (which accepts asynchronous slots) or `DocumentOptions<SyncDocumentSlot>` for a guaranteed synchronous string. The named `DocumentSlot` type also describes an individual asynchronous slot. All three are available from the root or `lume-ssr/render`.

```ts
import { renderDocument, type DocumentOptions, type SyncDocumentSlot } from 'lume-ssr/render';

export function layout(options: DocumentOptions<SyncDocumentSlot>): string {
    return renderDocument({ lang: 'en', ...options });
}
```

A promise in any slot of this synchronous helper is a type error. Use `DocumentOptions` and await the result when slots can be asynchronous.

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

Combine shared and page-specific head entries without manually joining or awaiting them:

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

The built-in charset and viewport remain first. The renderer does not deduplicate or hoist metadata; choose the title, canonical URL and other singleton entries in your application. Slot strings remain trusted HTML; use elements for untrusted data. A custom viewport still requires a custom document shell.

Choose attribute names and interpreted values (such as inline styles and events) in application code, just as with `h()`. The helper does not run element plugins for its document shell. If you need a different viewport, doctype or head structure, compose the whole document with `h()` and prepend the doctype yourself.
