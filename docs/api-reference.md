# API reference

Import the renderer from `lume-ssr`. Choose the part of the API you need.

| Page | Functions |
| --- | --- |
| [Elements and JSX](api-elements.md) | `h`, `Fragment`, `renderChildren`, JSX setup |
| [Rendering documents](api-rendering.md) | `renderToString`, `renderArray`, `renderDocument` |
| [Streams and Fetch](api-streams.md) | `renderToStream`, `renderSequence`, `sequenceResponse`, `Suspense`, `htmlResponse` |
| [Plugins and utilities](api-utilities.md) | `use`, accessibility warnings, `serializeState`, HTML helpers |

Plain JavaScript needs no compiler. See the [standalone example](../examples/standalone.mjs) and [trust boundaries](../SECURITY.md).

Existing import paths remain available: `lume-ssr/jsx`, `lume-ssr/render` and `lume-ssr/utils` expose the corresponding typed helpers. `lume-ssr/jsx-runtime` and `lume-ssr/jsx-dev-runtime` support automatic JSX transforms.

The links below preserve the section names and bookmarks from the former single reference page.

## JSX setup

[Read this section](api-elements.md#jsx-setup).

### Automatic runtime (recommended)

[Read this section](api-elements.md#automatic-runtime-recommended).

### Classic pragma

[Read this section](api-elements.md#classic-pragma).

### Components with children

[Read this section](api-elements.md#components-with-children).

### Using more than one JSX provider

[Read this section](api-elements.md#using-more-than-one-jsx-provider).

## `h(type, props, ...children)`

[Read this section](api-elements.md#htype-props-children).

### Inline SVG and MathML

[Read this section](api-elements.md#inline-svg-and-mathml).

### Text in special HTML elements

[Read this section](api-elements.md#text-in-special-html-elements).

## `Fragment`

[Read this section](api-elements.md#fragment).

## `renderChildren(children)`

[Read this section](api-elements.md#renderchildrenchildren).

## `renderToString(component, props)`

[Read this section](api-rendering.md#rendertostringcomponent-props).

### Direct calls in TypeScript

[Read this section](api-rendering.md#direct-calls-in-typescript).

## `renderToStream(component, props?, options?)`

[Read this section](api-streams.md#rendertostreamcomponent-props-options).

### Node HTTP streaming

[Read this section](api-streams.md#node-http-streaming).

## `renderSequence(open, options?)`

[Read this section](api-streams.md#rendersequenceopen-options).

## `sequenceResponse(open, init?)`

[Read this section](api-streams.md#sequenceresponseopen-init).

## `Suspense`

[Read this section](api-streams.md#suspense).

### Stream policy

[Read this section](api-streams.md#stream-policy).

### Stream lifecycle

[Read this section](api-streams.md#stream-lifecycle).

## `htmlResponse(component, init?)`

[Read this section](api-streams.md#htmlresponsecomponent-init).

## `use(plugin)` / `unuse(name)`

[Read this section](api-utilities.md#useplugin--unusename).

## `enableA11yWarnings(handler?)` / `disableA11yWarnings()`

[Read this section](api-utilities.md#enablea11ywarningshandler--disablea11ywarnings).

## `renderArray(items, renderFn)`

[Read this section](api-rendering.md#renderarrayitems-renderfn).

## `serializeState(state, options)`

[Read this section](api-utilities.md#serializestatestate-options).

## `renderDocument(options)`

[Read this section](api-rendering.md#renderdocumentoptions).

## `formatAttributes(props)` and `formatStyle(style)`

[Read this section](api-utilities.md#formatattributesprops-and-formatstylestyle).

## `raw(str)`

[Read this section](api-utilities.md#rawstr).

## `escapeHtml(str)`

[Read this section](api-utilities.md#escapehtmlstr).

## `SafeString`

[Read this section](api-utilities.md#safestring).
