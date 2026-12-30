# Elements and JSX

Create elements, write components and configure JSX. See [API overview](api-reference.md).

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

`lume-ssr/jsx-runtime` exports `jsx`, `jsxs` and `Fragment`, and `lume-ssr/jsx-dev-runtime` exports `jsxDEV` and `Fragment`. You don't call them yourself; the compiler does.

The automatic runtime treats JSX `key` as compiler metadata, not component data. Lume SSR does not need keys for HTML rendering.

- Some tools call `createElement` instead of `jsx` for an explicit key after a spread, such as `<Row {...fields} key={id} />`. This fallback removes the key before calling `h`.
- A direct `h` call or classic JSX may pass key through to a component. HTML elements never emit a key attribute.
- If a component needs an identifier, use a named prop (for example, `id`). Automatic JSX and its development runtime reject components that require a key prop. Optional JSX key syntax still works.

Do not rely on a spread-only expression forwarding key; adding an explicit key can change which transform the compiler uses.

### Classic pragma

```javascript
/** @jsx h */
/** @jsxFrag Fragment */
import { h, Fragment } from 'lume-ssr';
```

Import the factory as a named binding (from `lume-ssr` or `lume-ssr/jsx`) and configure the matching factory and fragment names. TypeScript resolves classic JSX types from `h.JSX` rather than an ambient global namespace.

### Components with children

With either transform, JSX accepts one child or a list for the standard `Component` type. The function receives a flat array with null, undefined and boolean entries removed. Promises remain in the array until rendered. Calling the function directly bypasses this step.

```tsx
import type { Component } from 'lume-ssr';

const Panel: Component<{ title: string }> = ({ title, children = [] }) =>
    <section><h2>{title}</h2>{children.map(c => <div>{c}</div>)}</section>;

const example = <Panel title="Stock"><p>Tea &amp; coffee</p></Panel>;
```

For a component that accepts only text children, declare an array of strings; a single compatible text child is accepted by JSX:

```tsx
import type { Component } from 'lume-ssr';

const Labels: Component<{ children: readonly string[] }> = ({ children }) =>
    <ul>{children.map(label => <li>{label}</li>)}</ul>;

const one = <Labels>Tea &amp; coffee</Labels>;
const many = <Labels>Tea{'Coffee'}</Labels>;
```

**Declare arrays, not scalar children.** A component with `children: string` or `children?: string` is rejected in JSX because the factory passes an array, even when there is only one child or none. Use `children: string[]` or a named prop such as `label`. Direct calls still follow the function's declared props.

**Readonly inputs work.** Ordinary child trees can include readonly arrays and tuples (including `as const` and frozen lists), even inside promises and ordered-stream callbacks. For example:

```tsx
const labels = ['Tea', 'Coffee'] as const;
<Panel title="Menu">{labels}</Panel>
```

Components receive a fresh, mutable, normalized children array. The source array is not mutated.

**When children have a narrow type:**

- Fixed and required variadic tuple types keep their declared shape in JSX. A readonly tuple must have stable, non-array positions that will not be filtered out. A finite optional tuple can include every stable position or omit one optional trailing position when the type proves those positions stable.
- For narrower array types, readonly inputs accept compatible flat leaves, not nested arrays or null/boolean/undefined holes. Broad `Child[]` inputs can contain recursive readonly arrays.
- The types conservatively reject filtered or nested readonly tuple positions, unknown/any tuple members, and ambiguous optional/rest shapes. Omitting an optional suffix in some `Component`-annotated tuple intersections may still be rejected; use a plain function with declared readonly tuple props, or a mutable tuple as before.
- Existing mutable and already-declared readonly props retain their previous checking. Type checks do not prove the runtime length or content of every normalized shape. Check dynamic input yourself.

Keep render trees finite and stable. If existing code assigns a resolved `Child` to a union that only allows mutable arrays, accept `readonly Child[]` as well or copy before intentionally mutating it. These are component-prop type checks, not HTML validation or sanitization.

### Using more than one JSX provider

lume-ssr no longer declares a global `JSX` namespace. If your application previously used its global `JSX.Element`, import the type explicitly (`import type { Element } from 'lume-ssr'`). Alternatively use `h.JSX.Element` with a named factory import, or import the automatic runtime's namespace (`import type { JSX as LumeJSX } from 'lume-ssr/jsx-runtime'`).

In an automatic-JSX TypeScript project, separate modules can select their own provider with a file-level directive, for example:

```tsx
/** @jsxImportSource lume-ssr */
import { renderToString } from 'lume-ssr';
export const html = await renderToString(<p>Hello</p>);
```

Keep each JSX tree and its return values with the chosen provider. This supports coexisting type declarations; it does not make other providers' component or virtual-node values valid lume-ssr children. For classic JSX, use the named `h` factory shown above rather than relying on a global type fallback. With TypeScript 5.4.5, use a separate classic JSX configuration (`jsx: "react"`) rather than mixing a file-level classic pragma with another provider's automatic `jsxImportSource` in one configuration; the mixed per-file case is verified with TypeScript 5.9.3.

## `h(type, props, ...children)`

Create an HTML element or call a component.

- `type`: HTML tag name (string) or component function.
- `props`: Object containing attributes/props.
- `children`: Child elements.

When called without positional children, `h` reads an own `props.children` value. This also applies to classic JSX spreads. Positional children take precedence even when the sole child is `undefined`.

HTML tags and Fragment return a `SafeString`, or a native `Promise<SafeString>` when async. Function components return their own result, which can be trusted markup or a promise-like value resolving to it. Prefer returning elements so they compose the same way as roots and children.

`ComponentResult` and JSX `Element` are broad types: a promise-like result need not implement `catch` or `finally`. Use `await result` or `Promise.resolve(result).catch(...)` when handling a broad result. Native async functions retain their inferred native Promise through direct factories such as `h`. Use `satisfies Component<Props>` rather than a broad annotation when you want that inference. Existing code that assumes all asynchronous broad component results have native Promise methods must make this adjustment.

Void elements and elements using nonempty `dangerouslySetInnerHTML.__html` ignore their children. The renderer observes discarded native promises without waiting for them or calling lazy thenables' methods. This does not cancel application work. Avoid starting work for ignored children. Components and trusted plugins remain responsible for application work they discard themselves; exotic promises with custom species hooks are also application-owned.

Security behavior:
- String children and attribute values are HTML-escaped.
- Attribute names containing characters that could break out of the tag (whitespace, quotes, `=`, `>`, `/`) are dropped. Alpine/Vue-style names (`@click`, `:class`, `x-on:click.prevent`) are allowed.
- Invalid tag names throw. Lowercase hyphenated custom element names can also contain ASCII underscores and dots, such as `inventory-card_v2` or `h('inventory-card.v2', null)`. Use the factory for dotted names rather than JSX member syntax. This is a conservative accepted-name subset, not a full native registry-name validator. Tag selection remains application-controlled.
- Choose attributes yourself and validate interpreted values such as URLs, CSS and event code. An iframe's [`srcdoc`](https://html.spec.whatwg.org/multipage/iframe-embed-object.html#attr-iframe-srcdoc) is a separate HTML document. The browser decodes the outer attribute before parsing that document, so only supply trusted HTML there.

Attribute handling:
- `className` → `class`, `htmlFor` → `for`.
- `style` accepts an object (`{ backgroundColor: 'red' }` → `background-color: red`). Both `WebkitLineClamp` and `webkitLineClamp` produce `-webkit-line-clamp`; the CSSOM alias `cssFloat` produces `float`. Prefer `float` in new declarations. You can also write dashed CSS names directly, especially for other browser-specific names. Custom property names such as `--accentColor` keep their original casing. Use strings for values with units (such as `"20px"`); numbers are serialized as plain numbers, without automatic units. Style object values are typed as strings or numbers; omit optional keys rather than passing null or undefined as a value. A style string is escaped as an attribute but otherwise passed through.
- Boolean props use bare attributes (`disabled`) when true, and are omitted when false, with these HTML and ARIA keyword exceptions:
  - `aria-*`, `draggable`, `spellcheck`, `contenteditable`, `writingsuggestions`: `"true"` / `"false"`.
  - `translate`: `"yes"` / `"no"`. For example, `h('code', { translate: false }, command)` marks a command as not translatable.
  - `autocorrect`: `"on"` / `"off"`. Use `false` to override an inherited on state in browsers that support this attribute; it does not turn off autocomplete.
  String values remain literal. For example, use `hidden="until-found"` or `contenteditable="plaintext-only"` in typed JSX. Pass `null` or `undefined` to omit a prop and allow the native default or inheritance. Use `writingsuggestions={false}` to opt out of writing suggestions in browsers that implement the attribute. The typed keyword unions list standard lowercase values; code reading these attributes from `HTMLAttributes` may need to check whether a value is a string or boolean.
- Tag and ordinary attribute case is preserved (SVG `<feGaussianBlur>`, `viewBox` work). HTML event prefixes and boolean ARIA/enumerated attribute names are recognized ASCII case-insensitively.
- Non-string `on*` props are dropped regardless of ASCII letter case. String values render as classic lowercase `onclick="..."` attributes; their code must be application-controlled.

Native forms use ordinary HTML: input value, checked, selected on option, and textarea children. For the five explicitly typed boolean form attributes (checked, disabled, required, readonly and selected), use a boolean or the native empty-string or lowercase attribute-name spelling, such as `<input required="" />` or `<option selected="selected">A</option>`. Both string spellings mean true because the attribute is present. Use `false` (not `"false"`) to omit it. Code reading these five fields from `HTMLAttributes` must account for the string spellings; use presence semantics rather than JavaScript truthiness, since an empty string also enables the attribute. React-style controlled/defaultValue props do not provide browser state management. See [editable forms](api-streams.md#editable-forms) for safe progressive placement.

### Inline SVG and MathML

Use native markup names such as `stroke-width`, `viewBox` and `linearGradient`. The HTML parser assigns namespaces. This renderer does not infer attribute value types from the surrounding namespace or map React-specific SVG names. For keyword attributes such as MathML `displaystyle` and SVG `preserveAlpha`, pass literal strings (`"true"` or `"false"`), not JSX booleans. Do not treat escaped SVG markup as sanitized SVG; names, URLs and interpreted values remain application-controlled. See the [inline report example](https://github.com/sathvikc/lume-ssr/blob/main/examples/foreign-content/README.md).

### Text in special HTML elements

For normal rendered children of HTML `textarea`, `pre` and `listing`, the renderer inserts a compensating LF if the rendered content starts with a literal CR or LF. The HTML parser ignores its first LF, and normalizes CR/CRLF to LF. This keeps ordinary leading line breaks in the parsed value. Explicit `dangerouslySetInnerHTML` and trusted whole-element markup retain byte-level control and are not compensated.

String children of `script` and `style` are still HTML-escaped. The HTML parser does not decode character references inside these bodies, so escaped text need not be equivalent JavaScript or CSS. Use external scripts or styles, or `raw()` only around audited, fixed code you control (never interpolated input). Use `serializeState` for JSON data. The application must ensure that trusted raw-text code cannot close its enclosing element.

## `Fragment`

Render children without a wrapper. Pass data here for escaped text at the root.

## `renderChildren(children)`

Join a readonly or mutable array using child semantics. Strings escape, rendered elements pass through, and booleans, null and undefined disappear. Nested arrays and promises retain input order. Returns a string for synchronous children. If any child is asynchronous, it returns a promise. A rejected child rejects the result. An array repeatedly revealed by asynchronous resolution along the same render branch rejects with a TypeError. Reusing the same array or promise in independent sibling branches is allowed. Supply a finite, acyclic tree that stays stable while rendering; there is no general recursion or resource limit.
