# Per-request asset paths with ordinary components

Register process-wide element defaults once, and pass the tenant selected by your application's authorization layer to components that need it. The renderer does not require an ambient request variable, a tenant plugin registry or a framework.

```tsx
import { h, use } from 'lume-ssr';

// At server startup: the same default for every tenant.
use({
    name: 'image-defaults',
    element(tag, props) {
        if (tag === 'img') return { props: { loading: 'lazy', ...props } };
    }
});

function TenantImage({ tenant, asset, alt }) {
    // tenant.assets and asset are approved by the application.
    return <img src={tenant.assets + asset} alt={alt} />;
}
```

In a real app, resolve the authorized tenant before rendering, keep its request context immutable, and validate paths and interpreted values at the application boundary. The [typed example](view.tsx) selects fixed tenant configs and a union of two asset names. The same explicit context goes into the delayed data load, image component, language/theme attributes and error-recovery closure. Ordinary JSX escaping handles text, not URL authorization.

Avoid installing or removing tenant-specific hooks during requests. Even an async component that initially runs in request A may resume after request B registers a different global hook. A try/finally around a handler does not isolate an overlapping response or its later pulls. The test includes a deliberately wrong synthetic implementation on a separate isolated server, not a recommended pattern.

## Run the proof locally

The fixture uses only fictional public tenant names, a synthetic image and gated data. Its URL selects a fixed configuration, **not an authentication mechanism**. Do not expose these task-control routes or copy the negative control into an application. With Node 24, npm, and an official Chrome for Testing headless-shell executable:

```sh
demo="$(mktemp -d)"
tarball="$demo/$(npm pack --ignore-scripts --pack-destination "$demo" --silent)"
cp examples/tenant-composition/{view.tsx,server.mjs,verify.mjs} "$demo/"
cd "$demo"
npm init -y
npm pkg set type=module
npm install --ignore-scripts --save-exact "$tarball" typescript@5.9.3 playwright@1.64.1
npx tsc --strict --module NodeNext --target ES2022 --jsx react-jsx --jsxImportSource lume-ssr view.tsx
node --unhandled-rejections=strict verify.mjs /absolute/path/to/chrome-headless-shell
```

The server uses Node HTTP, a Fetch response, and the native stream pipeline. The component functions themselves are portable. Other transports and deployment environments were not tested here.

## Observed results

Three repeat-identical [receipts](evidence.json) on Node 24.24.0, actual installed 0.7.1 and sandboxed Chrome 156.0.8078.4 (Playwright 1.64.1).

- Eight concurrently held HTTP requests (two tenants × progressive, resolved, ordered and progressive recovery). The beta responses all finish while alpha is still held. No tested output contains the other tenant's asset prefix, labels or data. The resolved and ordered complete HTML agree exactly: alpha 479B and beta 469B; each progressive response has a distinct matching CSP nonce.
- Eight real browser navigations with each pair held concurrently: JavaScript disabled for resolved/ordered, enabled for progressive/recovery under nonce CSP. Both actual image requests and parsed attributes use the selected tenant's path; language, theme, image alt, loading default and literal text agree. The negative-looking text remains ordinary content.
- On the isolated deliberately unsafe server, the alpha shell uses `/assets/alpha/logo.svg`. After beta's request replaces the global hook, the delayed alpha component emits `/assets/beta/detail.svg` even though its data still belongs to alpha. The safe component version never performs that global mutation.
- Resolved HEAD has no task and matching metadata; both methods report deterministic unknown-tenant 404 and duplicate-task 503.

The example demonstrates the failure of this specific global mutation pattern and the correction for these fictional requests. It is not a tenant authentication, cache isolation, production security, benchmark, or general leakage guarantee. Use the separate [request-context probe](../fastify-http/README.md#request-context) for Node AsyncLocalStorage caveats and demand-gated recovery. Runtime and declaration files are unchanged; the original tested archive SHA256 is `cbb7bf3f17aa2854e8c5f38d2ccf465dc2bcc74f45836df31dd4cdf22c331194`.
