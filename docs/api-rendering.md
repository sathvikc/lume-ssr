# Rendering documents

Render HTML strings, arrays and complete documents. See [API overview](api-reference.md).

## `renderToString(component, props)`

Convert a component or element to an HTML string. Plain strings are **trusted HTML** here, including array entries, resolved values and component results. The same applies to `renderToStream` and `htmlResponse`. Use `h(Fragment, null, text)` to render untrusted text.

- `component`: Component function, JSX element, or array of elements.
- `props`: Props object, required for a typed component with required props. Omit it only if the component accepts an empty object.
- **Returns**: `string` (if sync) or `Promise<string>` (if async) — just `await` it. The same asynchronous array cycle check as [renderChildren](api-elements.md#renderchildrenchildren) applies to root arrays; independent sibling reuse is allowed.

### Render untrusted text without a wrapper

Use Fragment when a rendering boundary accepts already serialized markup but your value is data. Its ordinary child rules escape nested strings and promises; only explicitly trusted rendered markup passes through.

```js
import { Fragment, h, htmlResponse, renderDocument, renderToString } from 'lume-ssr';

const label = '<Seasonal>';
const content = () => Fragment({ children: [label, Promise.resolve(' A & B')] });

console.log(await renderToString(content)); // &lt;Seasonal&gt; A &amp; B
const response = htmlResponse(content, { progressive: false });
const document = await renderDocument({ body: h('main', null, content()) });
```

The same fragment can be returned from a renderArray callback or used in another element. Ordered renderSequence and sequenceResponse already use child escaping on each yield or callback. Do not turn the finished fragment back into a plain string before passing it as a child, because that would escape its markup again.

These rules cover ordinary HTML text only, not interpreted URLs, CSS, inline scripts, event handlers or iframe srcdoc. Raw HTML and plugin transformations are trusted application code. Do not pass untrusted strings directly to the trusted-root APIs or to raw().

### Direct calls in TypeScript

Annotate the component's props once; direct rendering calls and JSX both check the declared shape. For example:

```ts
const Ticket = ({ id }: { id: number }) => h('p', null, id);
const html = await renderToString(Ticket, { id: 42 });
const response = htmlResponse(Ticket, { props: { id: 42 } });
// renderToString(Ticket) and h(Ticket, { id: '42' }) are type errors.
```

The direct render helpers pass props unchanged (or `{}` when omitted). They do not create a children array. A component that requires children needs them in those props. In contrast, `h`, `createElement` and the JSX runtimes always supply a normalized children array. Factory calls and JSX require a component children type compatible with an array, not a scalar-only declaration. JSX additionally accepts a single compatible member of an ordinary typed array; see [components with children](api-elements.md#components-with-children). Check narrower element types or tuple lengths when input is dynamic. Types cannot prove the number or content of children after flattening/filtering. The compiler fallback `createElement` removes the key before calling the component. Use a normal named prop for required identifiers; a required `key` prop is not accepted by automatic JSX or its createElement fallback. Classic h and direct component calls can still receive a key in their props. An entire-parameter default containing required fields is not a substitute for passing those fields: the renderer passes an empty object rather than undefined.

A union of possible component functions needs props valid for each function, or narrow to the selected component first. Explicit props type arguments to the render helpers remain supported. For generic or overloaded components, specialize the component when prop types depend on each other (see below). Pre-rendered strings, SafeString, arrays, promises and unknown non-component data remain supported. Unknown or any values lose static guarantees; this does not validate trusted HTML at runtime. TypeScript 5.4 or newer is required by these declarations; the runtime does not require TypeScript.

### Generic components

JSX can infer a row type from the rows and use it for a callback. Direct rendering helpers instead extract the component's declared parameter type. For a generic function this may be the bound, not the row type you intended. It can reject a valid callback or accept mismatched dependent props.

For example, in a TSX file:

```tsx
import { h, renderToString, htmlResponse } from 'lume-ssr';

type Row = { id: number };
type Product = Row & { name: string };

function List<T extends Row>({ rows, cell }: {
    rows: readonly T[];
    cell: (row: T) => string;
}) {
    return <ul>{rows.map(row => <li>{cell(row)}</li>)}</ul>;
}

const rows: Product[] = [{ id: 1, name: 'Tea & coffee' }];
const element = <List rows={rows} cell={row => row.name} />;

// Specialize once for direct calls: no wrapper or type assertion needed.
const ProductList = List<Product>;
const props = { rows, cell: (row: Product) => row.name };
const html = await renderToString(ProductList, props);
const response = htmlResponse(ProductList, { props, progressive: false });
// Both render <ul><li>Tea &amp; coffee</li></ul>.
```

The same alias works with h, renderToStream and JSX. You can write `<List<Product> ... />` for an explicit JSX type argument, or pass a callback such as `() => <List {...props} />` to renderToString, renderToStream or htmlResponse to defer evaluation. In an ordered response, the mapper can return ordinary inferred JSX from its typed row.

This is a TypeScript [instantiation expression](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-7.html#instantiation-expressions), not a new Lume API. Specialization matters when one prop selects another's type (for example a numeric field and its value); the unspecialized direct calls may only check the union of the possible values. For overloaded components, a typed wrapper is useful when [Parameters](https://www.typescriptlang.org/docs/handbook/utility-types.html#parameterstype) exposes only the last signature. Validate external data separately; specialization is compile-time only.

## `renderArray(items, renderFn)`

Joins callback results in input order. Return a string of trusted HTML, a SafeString, or a promise of either. The result is synchronous for empty and fully synchronous arrays. Otherwise await it. A synchronous throw before the first async result propagates immediately; already-started native promises supplied in the failed list are observed without reading unused accessors or starting lazy work. Later throws reject the result. This is rejection observation, not cancellation; work not supplied to the renderer remains yours. To compose a list as children, prefer `items.map(item => <Row item={item} />)`. A final string passed as a child escapes again.

- `items`: An array of data items, including readonly arrays and tuples. The renderer does not mutate the array; the callback receives the item as supplied.
- `renderFn`: Function to render each item.

If you write a stand-in typed as `typeof renderArray`, its input parameter must also accept `readonly T[]`.

## `renderDocument(options)`

Create a complete HTML document with a doctype, charset and viewport meta tags.

- `options`: Object with `head`, `body`, `scripts`, `lang` (default `en`), and optional `viewport`, `htmlAttrs` and `bodyAttrs`.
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

The built-in charset and generated viewport (when enabled) remain first. The renderer does not deduplicate or hoist metadata; choose the title, canonical URL and other singleton entries in your application. Slot strings remain trusted HTML; use elements for untrusted data.

Override the viewport content for an edge-to-edge mobile layout, or use `viewport: false` to omit the generated tag. With neither option the default remains `width=device-width, initial-scale=1.0`.

```js
const page = renderDocument({
    viewport: 'width=device-width, initial-scale=1.0, viewport-fit=cover',
    body: h('main', null, 'Hello')
});
```

Use CSS `env(safe-area-inset-*)` to keep important content away from display cutouts, and leave zoom enabled. The viewport string is attribute-escaped, not interpreted or validated by Lume SSR. If you supply your own viewport meta tag in `head`, set `viewport: false` to avoid duplicating it.

Choose attribute names and interpreted values (such as inline styles and events) in application code, just as with `h()`. The helper does not run element plugins for its document shell. If you need a different doctype, charset or head structure, compose the whole document with `h()` and prepend the doctype yourself.
