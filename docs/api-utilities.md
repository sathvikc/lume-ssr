# Plugins and utilities

Extend elements, embed JSON and handle explicit trusted markup. See [API overview](api-reference.md).

## `use(plugin)` / `unuse(name)`

Register a plugin to inspect or change HTML elements during rendering. Returns an unregister function. See [plugins and integrations](extending.md) for the full contract and recipes.

```javascript
use({
  name: 'images',
  element(tag, props) {
    if (tag === 'img') return { props: { loading: 'lazy', ...props } };
  }
});
```

Use trusted plugins only. They run globally before validation and escaping. Pass request-specific values through component props.

Give each plugin a unique `name`. `unuse(name)` and the function returned by `use()` both remove the first registered plugin with that name, so two plugins sharing a name can't be removed independently. The name `a11y` is used by `enableA11yWarnings()`.

## `enableA11yWarnings(handler?)` / `disableA11yWarnings()`

Enable optional accessibility warnings during rendering. Without a `handler`, each warning goes to `console.warn` with the prefix `[lume-ssr a11y]`; pass a function to collect them yourself. Checks include: `<img>` without `alt`, `<iframe>` without a non-empty `title`, `<html>` with missing or empty `lang`, `<a>` without `href`, positive `tabindex`, and click handlers on non-interactive `<div>`/`<span>`. For image and anchor attributes, plain props containing null, undefined or false count as absent, just as in the output. HTML tag and attribute case does not affect these checks. An empty alt is intentional for decorative images. The checks do not evaluate attribute getters; their eventual values are unknown. Ordinary setter-only properties have no getter and are omitted by serialization, so they do not hide a missing attribute or a later emitted spelling.

The iframe warning recommends a descriptive title as in [WCAG technique H64](https://www.w3.org/WAI/WCAG22/Techniques/html/H64). It checks the first potentially emitted title regardless of casing. A missing or bare title, an empty string, or a string containing only JavaScript whitespace counts as empty; null, undefined and false are omitted. It does not read getters or coerce objects. Other naming attributes can affect the browser’s accessible name, but this recommendation still applies to the title attribute. It does not compute the accessible name, resolve aria-labelledby or determine whether nonempty text describes the content.

The HTML language warning checks the first emitted `lang` regardless of HTML tag or attribute casing. A bare `lang` counts as empty. A getter or object that could supply the first value leaves the diagnosis unknown. Nonempty values pass this check, which checks presence and emptiness only. The positive tabindex check considers the first emitted case-insensitive attribute, using HTML integer parsing and the signed tabIndex range. If the first possible attribute comes from a getter or object value, its eventual value is unknown; the check does not read or coerce it or guess from later duplicates. Use 0 or -1 for ordinary focus management; the check does not predict focus across the full document. The click-handler warning recognizes case-insensitive div, span and onclick names and only considers own enumerable string props the renderer emits. If the first possible onclick comes from a getter, it is unknown and the check does not evaluate it. Empty strings are still flagged as a prompt to check intent. The warning does not infer roles, keyboard handlers or label quality. As with other plugins, arbitrary Proxy traps can run during prop inspection. A href-less anchor can be a valid non-interactive placeholder, so treat that warning as a prompt to check author intent, not a conformance failure. These are element-level heuristics, not an accessibility audit; they do not check the quality of labels, URL validity or subsequent plugin transformations. Register the warning plugin after attribute-transforming plugins if you want it to see their changes.

```javascript
import { enableA11yWarnings } from 'lume-ssr';
if (process.env.NODE_ENV !== 'production') enableA11yWarnings();
```

## `serializeState(state, options)`

Embed data as JSON in a page using a `<script type="application/json">` tag. Escapes `<` inside the JSON payload, so values containing `</script>` cannot break out of the tag.

```javascript
serializeState({ count: 1 });
// <script type="application/json" id="__lume_state__">{"count":1}</script>

serializeState(data, { id: 'my-state' });
```

Undefined state serializes to null. Top-level functions, symbols and values whose toJSON returns undefined throw a TypeError. Native JSON errors such as cyclic values propagate. Read the data using standard DOM APIs.

```javascript
const state = JSON.parse(document.getElementById('__lume_state__').textContent);
```

## `formatAttributes(props)` and `formatStyle(style)`

Return serialized attributes (including leading spaces) and serialized CSS for a quoted style attribute, respectively. Both style keys and values are HTML-encoded. Applications must control CSS and URL policy.

## `raw(str)`

Marks a string as trusted HTML so it bypasses escaping. Only use with HTML you control — never with user input.

```javascript
h('div', null, raw('<strong>Fixed markup</strong>'))
```

`dangerouslySetInnerHTML={{ __html: ... }}` is also supported for familiarity.

## `escapeHtml(str)`

Escapes `&`, `<`, `>`, `"`, `'`. `SafeString` values pass through unescaped. Non-string values are returned unchanged.

## `SafeString`

A wrapper for HTML that is already rendered or explicitly trusted. `new SafeString(html)` wraps a string, and `toString()` returns it unchanged. Prefer `raw(html)`, which returns an existing `SafeString` as is.

## `isSelfClosing(tag)` and `camelToKebab(name)`

Available from `lume-ssr/utils`. `isSelfClosing` reports whether a tag is one of the HTML void elements the renderer writes without a closing tag, in any letter case. `camelToKebab` converts a camel-case CSS property name such as `backgroundColor` to `background-color`; `formatStyle` uses it.
