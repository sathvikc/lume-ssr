# API reference

Import the renderer from `lume-ssr`. Choose the part of the API you need.

| Page | Functions |
| --- | --- |
| [Elements and JSX](api-elements.md) | `h`, `Fragment`, `renderChildren`, `createElement`, JSX setup |
| [Rendering documents](api-rendering.md) | `renderToString`, `renderArray`, `renderDocument` |
| [Streams and Fetch](api-streams.md) | `renderToStream`, `renderSequence`, `sequenceResponse`, `Suspense`, `htmlResponse` |
| [Plugins and utilities](api-utilities.md) | `use`, `unuse`, accessibility warnings, `serializeState`, `raw`, `escapeHtml`, `SafeString`, attribute helpers |

Plain JavaScript needs no compiler. See the [standalone example](../examples/standalone.mjs) and [trust boundaries](../SECURITY.md).

The package root also has a default export, `{ h, Fragment, renderToString }`, for code that prefers `import lume from 'lume-ssr'`.

Existing import paths remain available: `lume-ssr/jsx`, `lume-ssr/render` and `lume-ssr/utils` expose the corresponding typed helpers. `lume-ssr/jsx-runtime` and `lume-ssr/jsx-dev-runtime` support automatic JSX transforms.

The links below preserve the section names and bookmarks from the former single reference page.

## JSX setup

[Configure the compiler](api-elements.md#jsx-setup).

### Automatic runtime (recommended)

[Use the automatic JSX transform](api-elements.md#automatic-runtime-recommended).

### Classic pragma

[Use the classic JSX factory](api-elements.md#classic-pragma).

### Components with children

[Pass typed children](api-elements.md#components-with-children).

### Using more than one JSX provider

[Keep different JSX runtimes in separate modules](api-elements.md#using-more-than-one-jsx-provider).

## `h(type, props, ...children)`

[Create elements and call components](api-elements.md#htype-props-children).

### Inline SVG and MathML

[Render SVG and MathML](api-elements.md#inline-svg-and-mathml).

### Text in special HTML elements

[Render text in special elements](api-elements.md#text-in-special-html-elements).

## `Fragment`

[Render text or elements without a wrapper](api-elements.md#fragment).

## `renderChildren(children)`

[Join child elements, text and promises](api-elements.md#renderchildrenchildren).

## `renderToString(component, props)`

[Render an HTML string](api-rendering.md#rendertostringcomponent-props).

### Direct calls in TypeScript

[Call typed render functions directly](api-rendering.md#direct-calls-in-typescript).

## `renderToStream(component, props?, options?)`

[Stream HTML bytes](api-streams.md#rendertostreamcomponent-props-options).

### Node HTTP streaming

[Send a stream over Node HTTP](api-streams.md#node-http-streaming).

## `renderSequence(open, options?)`

[Stream ordered records without browser scripts](api-streams.md#rendersequenceopen-options).

## `sequenceResponse(open, init?)`

[Return an ordered Fetch response](api-streams.md#sequenceresponseopen-init).

## `Suspense`

[Display a fallback while data loads](api-streams.md#suspense).

### Stream policy

[Choose progressive or resolved rendering](api-streams.md#stream-policy).

### Stream lifecycle

[Handle completion, failures and cancellation](api-streams.md#stream-lifecycle).

## `htmlResponse(component, init?)`

[Return an HTML Fetch response](api-streams.md#htmlresponsecomponent-init).

## `use(plugin)` / `unuse(name)`

[Register or remove an element plugin](api-utilities.md#useplugin--unusename).

## `enableA11yWarnings(handler?)` / `disableA11yWarnings()`

[Enable optional accessibility warnings](api-utilities.md#enablea11ywarningshandler--disablea11ywarnings).

## `renderArray(items, renderFn)`

[Render a list in input order](api-rendering.md#renderarrayitems-renderfn).

## `serializeState(state, options)`

[Embed JSON for browser code](api-utilities.md#serializestatestate-options).

## `renderDocument(options)`

[Render a complete HTML document](api-rendering.md#renderdocumentoptions).

## `formatAttributes(props)` and `formatStyle(style)`

[Format attributes or CSS](api-utilities.md#formatattributesprops-and-formatstylestyle).

## `raw(str)`

[Mark markup as trusted](api-utilities.md#rawstr).

## `escapeHtml(str)`

[Escape ordinary HTML text](api-utilities.md#escapehtmlstr).

## `SafeString`

[Understand the rendered markup wrapper](api-utilities.md#safestring).
