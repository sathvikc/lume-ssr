# Optional client behavior

Lume-SSR renders HTML without requiring client JavaScript. If a page needs
interactivity, attach behavior using native DOM APIs or a compatible client
library. lume-js is optional.

The [selective enhancement example](../examples/selective-enhancement/README.md)
uses one typed JSX display function on the server and in a browser loaded only
when a native disclosure first opens. Its request lifecycle and update region
are application code, not hydration or a new rendering API. For server-owned
views, fetching the HTML fragment is often simpler.

## Passing state from server to client

Use `serializeState()` to embed state safely. It emits a `<script type="application/json">` tag and escapes `<` inside the payload, so user data containing `</script>` cannot break out of the tag:

```javascript
// Server
import { renderToString, serializeState } from 'lume-ssr';

const html = await renderToString(<App />);
res.send(`<!DOCTYPE html>
  ${html}
  ${serializeState(state)}
  <script type="module" src="/client.js"></script>
`);
```

> ⚠️ Avoid the common `window.__STATE__ = ${JSON.stringify(state)}` pattern inside a
> `<script>` tag — if any state value contains `</script>`, it becomes an XSS hole.
> `serializeState()` encodes that JSON for this HTML context. All data sent
> to the browser is visible to the client; never include server secrets.

## Using Lume.js

Hydrate on the client:

```javascript
// Client
import { state, bindDom } from 'lume-js';

const initial = JSON.parse(document.getElementById('__lume_state__').textContent);
const store = state(initial);
bindDom(document.body, store);
```

lume-js binds existing `data-*` attributes rather than reconciling a client
VDOM tree. Your markup and binding names still need to match the client-side
behavior.

## Using Alpine.js

Embed Alpine.js directives directly in your JSX:

```jsx
const Counter = () => (
  <div x-data="{ count: 0 }">
    <span x-text="count"></span>
    <button {...{ '@click': 'count++' }}>Increment</button>
  </div>
);
```

Include the Alpine.js script in your HTML head.

## Using Vanilla JS

Add event listeners to the DOM elements:

```javascript
document.getElementById('my-button').addEventListener('click', () => {
  // ...
});
```
