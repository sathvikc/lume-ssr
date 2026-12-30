# Native disclosures

Use `details` and `summary` for ordinary show/hide controls. There is no client code to initialize or maintain.

```tsx
<details>
    <summary>Basic plan</summary>
    <p>5 projects, email support.</p>
</details>
<details>
    <summary>Team plan</summary>
    <p>20 projects, team permissions.</p>
</details>
```

Both panels can stay open. This is useful when people need to compare information.

For an exclusive group, give its members the same nonempty `name`. Mark at most one member initially open. Use a different name for each separate group, even if the groups have different parent elements. Names are scoped to the same document tree, not the surrounding section.

```tsx
<details name="delivery-help" open>
    <summary>Pickup</summary>
    <p>Collect at the local counter.</p>
</details>
<details name="delivery-help">
    <summary>Shipping</summary>
    <p>Delivery takes three to five days.</p>
</details>
```

Tab reaches the summary; Enter or Space toggles it. Keep the summary simple and place links or other controls in the disclosed content. Users may close every item. Prefer independent panels if hiding another answer would make comparing information harder.

## Run locally

In a temporary ESM project, install Lume SSR 0.12.3 or later and copy [view.tsx](view.tsx) and [server.mjs](server.mjs) into it. To test a checkout instead, install the tarball that `npm pack` creates there.

```sh
npm init -y
npm pkg set type=module
npm install lume-ssr@next
npm install -D typescript@5.9.3

npx tsc --strict --target ES2022 --module NodeNext --moduleResolution NodeNext \
  --jsx react-jsx --jsxImportSource lume-ssr view.tsx
node server.mjs
```

Open the loopback address printed by the server. The example has working links, independent comparison panels and two separately named exclusive groups. Turn off browser JavaScript and try Tab, Space and Enter.

The server also offers two local proof routes:

- `/collision`: intentionally repeats a group name across sections. The browser closes one of the two initially open panels, and opening an account panel can close a delivery panel. Do not use this pattern in an application.
- `/stream?key=demo`: sends all disclosure controls first, then waits before the status text. Change a disclosure and visit `/release?key=demo` from a second tab or use curl; the status arrives without resetting the controls. The release route is a local test gate, not a production API.

In the real Chromium 156 run, both keyboard interactions and the ordered stream worked with JavaScript disabled and `script-src 'none'`. If a browser lacks named-group support, ordinary independent disclosure behavior is an acceptable fallback; don't use exclusivity to enforce a business rule. This is not a complete accessibility or cross-browser support test.

[Actual screenshots, HTTP and browser receipts](../../evidence/releases/0.12.3/native-disclosures/README.md). See [the HTML standard](https://html.spec.whatwg.org/multipage/interactive-elements.html#the-details-element) and [Chrome's native accordion guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-components/accordion).
