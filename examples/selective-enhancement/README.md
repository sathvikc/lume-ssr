# A cart with optional client enhancement

[See actual browser screenshots](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/examples/screenshots/README.md#lazy-cart).

Render one typed JSX function on the server and, when useful, in the browser. An unopened cart loads only a small external loader. It does not fetch cart data or load the JSX renderer. Without JavaScript, the same disclosure, links and GET form still work.

This is an application example, not a hydration API. It uses fictional cart records and a loopback server. It does not install lume-js or another client library.

## Try the example

Start with the JavaScript project from the package [README](../../README.md#install-and-try). Copy the example's source from the installed package into that consumer:

```sh
cp -R node_modules/lume-ssr/examples/selective-enhancement ./cart-demo
npm install --save-dev typescript@5.9.3
npx tsc -p cart-demo/tsconfig.json
node cart-demo/server.mjs
```

Open the printed loopback URL. Choose demo A or B, then open the cart and filter it. Try “gloves”, “tea”, “slow” (a delayed empty result), and “fail” (an unsuccessful request followed by an ordinary retry). Turn off JavaScript: the disclosure opens natively and the filter form navigates to a full server-rendered cart. `/static` sends no script at all.

TypeScript translates TSX into normal ESM. No bundler is necessary: the demo serves exact installed JavaScript modules with an explicit import map. A production application's existing build or asset pipeline may bundle those modules if desired. Use plain h() calls instead of JSX to avoid even the syntax transformation.

## Decide what belongs on each side

- **view.tsx** contains only escaped display markup and typed values. Its compiled function renders full server results, server HTML fragments, and browser results after JSON. The browser does not receive the server's data store or fixture selection logic.
- **loader.mjs** observes the native details element's open-attribute transitions. A toggle event can coalesce a programmatic close/reopen within the same task; mutation records preserve the transition and clear old preview markup at the microtask checkpoint before rendering (not synchronously within the same JavaScript task). Import starts only at first open; a revision and pagehide guard prevent stale import completions from starting cart data work. Reopening fetches current data.
- **controller.mjs** owns this application's network and display request handling. It aborts superseded requests, checks a local revision before writing, clears private preview markup on close or an authorization failure, and retains the previous display on a temporary network or server failure. Reopening fetches current server data. Do not infer that aborting any promise stops arbitrary backend work; the loopback adapter explicitly clears its timer when a response connection closes.
- **server.mjs** owns fixture selection, filtering, route and cache policy. The neutral public shell is identical for both sample sessions; it never labels unknown cart contents “empty.” Data responses and complete personalized pages are private/no-store. The sample data does not implement authentication.

The sample uses three local alternatives. Select one from the links:

| Approach | Benefit | Cost |
|---|---|---|
| Shared JSX after JSON | Use the same typed display component on server and client; useful when an existing API returns JSON. | Ships the renderer to that interactive region, inserts trusted markup. |
| Native DOM after JSON | No renderer in the browser and uses textContent, dataset and DOM nodes. | Maintain the corresponding display structure in two places. |
| Native HTML fragment fetch | Server is the only rendering authority, no client renderer payload. | Requires an HTML fragment endpoint rather than only a JSON service. |

If the backend can serve fragments, choose that approach rather than adding client rendering just to use Lume-SSR in the browser. Use a richer interactive runtime for deeply stateful controls, editors and composition that need fine-grained DOM ownership.

## Security, caching and request handling

The HTML adapters assign only output from a fixed local JSX component with narrow validated JSON props, or from an explicit same-origin server fragment. The latter checks content type and a fixture response marker; neither check sanitizes arbitrary HTML. `innerHTML` is an application-owned trusted sink, and Trusted Types enforcement is not part of this recipe. Reserve URLs, script/style bodies, raw markup, handlers and srcdoc for controlled values. A CSP hash permits the static import map, and scripts/connections are same-origin; no unsafe-inline or eval is required.

No focusable children live in the replaced display region. The disclosure, filter and full-cart link are stable nodes. Replacing arbitrary interactive descendants would discard focus and state; this example does not promise general focus-preserving DOM reconciliation.

The shell can be cached because it contains no private data. Private responses must still be authorized on every request; a cookie and no-store are not an authentication or authorization system. The demo's synthetic selector cookies are not suitable for production. The demo does not detect an account/session change in another tab while the preview remains open; real apps must invalidate or clear the display when identity changes. Clear obsolete display state, never put session secrets in serialized props or shared caches, validate input, and protect real mutations from CSRF. Use HTTPS and appropriate session management. The loopback HTTP example has no mutations and no real accounts. For deployment, use content-addressed static assets with suitable cache headers instead of the example's short-lived development asset URLs.

References: [HTML details](https://html.spec.whatwg.org/multipage/interactive-elements.html#the-details-element), [Fetch abort](https://fetch.spec.whatwg.org/#abort-fetch), [HTTP caching](https://www.rfc-editor.org/rfc/rfc9111.html), [HTMX fragment swaps](https://htmx.org/attributes/hx-swap/).
