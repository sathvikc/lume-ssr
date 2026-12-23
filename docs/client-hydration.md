# Add browser behavior

Lume-SSR builds HTML. It does not attach event listeners or update the browser's DOM for you. Start with native links and forms; add JavaScript only when the interaction needs it.

The [cart example](../examples/selective-enhancement/README.md) compares three ways to add a preview: fetch an HTML fragment, build DOM nodes from JSON, or reuse a JSX component. If your server already returns HTML, the fragment approach is often simpler.

## Pass data to the browser

Use `serializeState()` to embed JSON in an HTML page:

```js
import { h, renderDocument, serializeState } from 'lume-ssr';

const page = await renderDocument({
    body: h('p', { id: 'count' }, 'Count: 1'),
    scripts: serializeState({ count: 1 }) +
        '<script type="module" src="/client.js"></script>'
});
console.log(page);
```

The helper escapes `<` inside JSON, including text such as `</script>`. Avoid placing ordinary `JSON.stringify` output in a script tag. Do not send secrets to the browser: users can read all serialized state.

In the browser, read the JSON with:

```js
const initial = JSON.parse(document.getElementById('__lume_state__').textContent);
```

## Use Lume.js (optional)

If you already use Lume.js, supply markup with matching `data-*` bindings and attach your store to the existing elements. This is not a virtual DOM or a built-in hydration mechanism.

```js
import { state, bindDom } from 'lume-js';

const initial = JSON.parse(document.getElementById('__lume_state__').textContent);
const store = state(initial);
bindDom(document.body, store);
```

## Use Alpine.js (optional)

Lume-SSR preserves supported directive names. With Alpine.js loaded, this JSX describes a simple counter:

```jsx
const Counter = () => (
  <div x-data="{ count: 0 }">
    <span x-text="count"></span>
    <button {...{ '@click': 'count++' }}>Increment</button>
  </div>
);
```

Choose the client library separately and keep executable attributes under your application's control.

## Use ordinary JavaScript

For a button rendered with `id="my-button"`, attach the behavior in your external browser module:

```js
document.getElementById('my-button').addEventListener('click', () => {
    // Update the page here.
});
```
