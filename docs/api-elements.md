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

Some transforms use a named `createElement` import from `lume-ssr` for a `key` after spread props, as in `<Row {...fields} key={id} />`. That compiler fallback delegates to `h` after removing the key. Intrinsic rendering omits key from HTML. A direct `h` call may forward key in component props, but the automatic runtime ignores its separate key argument. Rendering does not need keys; use an ordinary named prop for data the component needs. Automatic JSX (including development mode) rejects components that require a key prop because the compiler can remove key from the props object. Even if a spread-only expression forwards key in one transform, adding an explicit key can change that behavior. Classic h and direct calls retain their existing prop contract. Optional JSX key syntax remains available.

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

A scalar-only declaration such as `children: string` or `children?: string` is rejected in JSX, because the factory passes an array even for one or zero children. Change it to `children: string[]`, or use a named scalar prop such as `label`. Direct calls with explicitly supplied props still work as declared. Fixed and required variadic tuples retain their declared shape in JSX. New readonly tuple inputs must have stable non-array, non-filtered positions; finite optional tuples may supply all stable positions or omit one optional trailing position when the declared shape proves those slots stable. Arrays of arrays are not treated as a single child because the factory flattens them; flattening and filtering happen at runtime, so check narrower tuple lengths and element types when the input comes from dynamic data. This is a component-prop type check, not an HTML validator or sanitizer.

Readonly arrays and tuples (including `as const` and frozen lists) can be supplied directly as children, including inside promises and ordered sequence callbacks. For example, `const labels = ['Tea', 'Coffee'] as const; <Panel title="Menu">{labels}</Panel>`. No copy or cast is needed. The factory still gives components a fresh mutable normalized children array; it does not mutate the source array. Broad Child[] component inputs can contain recursive readonly arrays; for narrower declared lists the new readonly input accepts flat compatible leaves, not nested array members or null/boolean/undefined holes. Explicitly filtered or nested readonly tuple positions, unknown/any tuple members and ambiguous optional/rest shapes are conservatively refused. Omitting the optional suffix of some Component-annotated tuple intersections may also remain refused, even when supplying the full stable tuple works; a plain function can declare readonly tuple props directly, or the caller can supply a mutable tuple as before. Existing mutable and already-declared readonly props retain their previous checking; normalization is not a guarantee that every declared shape is preserved. Keep render trees finite and stable. Since Child now includes readonly array members, downstream code that explicitly assigned a resolved Child to a union containing only mutable arrays should accept readonly Child[] instead (or copy intentionally before mutation).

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

HTML tags return a `SafeString`, or a `Promise<SafeString>` when async. Function components return their own result. Prefer returning elements so they compose the same way as roots and children. Void elements and elements using nonempty `dangerouslySetInnerHTML.__html` ignore their children. The renderer observes discarded native promises without waiting for them or calling lazy thenables' methods. This does not cancel application work. Avoid starting work for ignored children. Components and trusted plugins remain responsible for application work they discard themselves; exotic promises with custom species hooks are also application-owned.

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
  - `translate`: `"yes"` / `"no"`. For example, `h('code', { translate: false }, command)`
    marks a command as not translatable.
  - `autocorrect`: `"on"` / `"off"`. Use `false` to override an inherited on state
    in browsers that support this attribute; it does not turn off autocomplete.
  String values remain literal. For example, use `hidden="until-found"` or `contenteditable="plaintext-only"` in typed JSX. Pass `null` or `undefined` to omit a prop and allow the native default or inheritance. Use `writingsuggestions={false}` to opt out of writing suggestions in browsers that implement the attribute. The typed keyword unions list standard lowercase values; code reading these attributes from `HTMLAttributes` may need to check whether a value is a string or boolean.
- Tag and ordinary attribute case is preserved (SVG `<feGaussianBlur>`, `viewBox` work). HTML event prefixes and boolean ARIA/enumerated attribute names are recognized ASCII case-insensitively.
- Non-string `on*` props are dropped regardless of ASCII letter case. String values render as classic lowercase `onclick="..."` attributes; their code must be application-controlled.

Native forms use ordinary HTML: input value, checked, selected on option, and textarea children. For the five explicitly typed boolean form attributes (checked, disabled, required, readonly and selected), use a boolean or the native empty-string or lowercase attribute-name spelling, such as `<input required="" />` or `<option selected="selected">A</option>`. Both string spellings mean true because the attribute is present. Use `false` (not `"false"`) to omit it. Code reading these five fields from `HTMLAttributes` must account for the string spellings; use presence semantics rather than JavaScript truthiness, since an empty string also enables the attribute. React-style controlled/defaultValue props do not provide browser state management. See [editable forms](api-streams.md#editable-forms) for safe progressive placement.

### Inline SVG and MathML

Use native markup names such as `stroke-width`, `viewBox` and `linearGradient`. The HTML parser assigns namespaces. This renderer does not infer attribute value types from the surrounding namespace or map React-specific SVG names. For keyword attributes such as MathML `displaystyle` and SVG `preserveAlpha`, pass literal strings (`"true"` or `"false"`), not JSX booleans. Do not treat escaped SVG markup as sanitized SVG; names, URLs and interpreted values remain application-controlled. See the [inline report example](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/foreign-content/README.md).

### Text in special HTML elements

For normal rendered children of HTML `textarea`, `pre` and `listing`, the renderer inserts a compensating LF if the rendered content starts with a literal CR or LF. The HTML parser ignores its first LF, and normalizes CR/CRLF to LF. This keeps ordinary leading line breaks in the parsed value. Explicit `dangerouslySetInnerHTML` and trusted whole-element markup retain byte-level control and are not compensated.

String children of `script` and `style` are still HTML-escaped. The HTML parser does not decode character references inside these bodies, so escaped text need not be equivalent JavaScript or CSS. Use external scripts or styles, or `raw()` only around audited, fixed code you control (never interpolated input). Use `serializeState` for JSON data. The application must ensure that trusted raw-text code cannot close its enclosing element.

## `Fragment`

Render children without a wrapper. Pass data here for escaped text at the root.

## `renderChildren(children)`

Join a readonly or mutable array using child semantics. Strings escape, rendered elements pass through, and booleans, null and undefined disappear. Nested arrays and promises retain input order. Returns a string for synchronous children. If any child is asynchronous, it returns a promise. A rejected child rejects the result. An array repeatedly revealed by asynchronous resolution along the same render branch rejects with a TypeError. Reusing the same array or promise in independent sibling branches is allowed. Supply a finite, acyclic tree that stays stable while rendering; there is no general recursion or resource limit.
