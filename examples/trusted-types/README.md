# Progressive regions under nonce CSP and Trusted Types

The renderer's optional progressive swaps move the browser-parsed contents of a template into the matching live DOM node. They do not assign an HTML string to innerHTML or create a Trusted Types policy. The current built-in swap path was tested in Chrome with both a matching nonce-based script policy and Trusted Types enforcement.

```js
import { randomBytes } from 'node:crypto';
import { htmlResponse } from 'lume-ssr';

function sendPage() {
    const nonce = randomBytes(18).toString('base64');
    const csp = "default-src 'none'; base-uri 'none'; object-src 'none'; " +
        "script-src 'nonce-" + nonce + "' 'strict-dynamic'; " +
        "style-src 'none'; style-src-attr 'unsafe-inline'; " +
        "require-trusted-types-for 'script'; trusted-types 'none'";
    return htmlResponse(Page, {
        nonce,
        headers: { 'content-security-policy': csp, 'cache-control': 'no-store' }
    });
}
```

Generate a fresh nonce per response in the server. This policy is for the small example, not a universal policy to copy into every application. The style attribute allowance is separate from script permissions and allows the temporary boundary's display:contents style. If you cannot allow inline styles or nonce scripts, choose resolved rendering or ordered script-free streams when suitable. Do not add a permissive Trusted Types policy or relax script CSP merely to make an unrelated application sink work.

Trusted Types enforcement controls designated DOM injection sinks; it does not sanitize server-generated HTML. Continue to use ordinary escaped text, audited trusted markup and validated interpreted URLs, CSS and attributes. This result does not authorize application innerHTML, script insertion, custom client code or partial HTML adapters; those remain application responsibilities.

References: [Trusted Types enforcement and policy directives](https://www.w3.org/TR/trusted-types/#csp), [CSP nonce and strict-dynamic](https://www.w3.org/TR/CSP3/#strict-dynamic-usage), [CSP style-src-attr](https://www.w3.org/TR/CSP3/#directive-style-src-attr). Browser support varies; verify enforcement independently on the browser versions you support.

## Reproduce

With Node24, npm and an official Chrome for Testing headless-shell executable:

```sh
demo="$(mktemp -d)"
tarball="$demo/$(npm pack --ignore-scripts --pack-destination "$demo" --silent)"
cp examples/trusted-types/{view.tsx,server.mjs,verify.mjs} "$demo/"
cd "$demo"
npm init -y
npm pkg set type=module
npm install --ignore-scripts --save-exact "$tarball" typescript@5.9.3 playwright@1.64.1
npx tsc --strict --module NodeNext --target ES2022 --jsx react-jsx --jsxImportSource lume-ssr view.tsx
node --unhandled-rejections=strict verify.mjs /absolute/path/to/chrome-headless-shell
```

The fixture uses only loopback, synthetic literal text and controlled gates. Its isolated negative page contains a test-only nonce-authorized script. Positive pages have no authored client script; the test harness registers a violation listener outside the delivered HTML. The verifier requires an actually supporting browser and confirmed enforcement, not just the presence of a policy header.

## Observed

Three repeat-identical [receipts](evidence.json) with installed0.7.2, Node24.24.0, sandboxed official Chrome156.0.8078.4 and Playwright1.64.1. Random nonce strings are replaced only for the recorded HTML hash, not in the delivered markup.

| Scenario | Actual result |
| --- | --- |
| Independent enforcement control | Ordinary nonce-authorized innerHTML string and policy creation attempt both throw TypeError; two enforced violation events; sink unchanged, no policy created. |
| Child-first and parent-first nested swaps | Independent sibling finishes first; child appears only after parent marker is live; 1,627B each, four matching nonce scripts, zero observed violations. |
| Late parent failure | Recovery replaces parent fallback, retires pending child, independent sibling completes; 1,257B, three matching nonce scripts, zero observed violations. |
| Wrong nonce | Four enforced script-src-elem inline script violations, fallbacks remain. |
| Resolved and ordered, JavaScript disabled | 716B and 557B respectively, complete escaped content, zero scripts or swap markers. |

In each successful progressive case text containing tag-looking and template-closing strings remains literal, no img or handler attribute is parsed, and an edited input outside replaced regions retains its node, value and focus. The positive cases create no Trusted Types policy and the test observes no CSP events or uncaught errors. The ordinary sink control independently proves both directives are enforced in this tested browser. No claim for unsupported browsers, arbitrary raw markup, other client adapters, security certification or all CSP combinations. Runtime and declarations unchanged; original installed package SHA256 `11001981d8290356d7d51ae543a3dec28efd7d78e69671b930b86141762072e8`.
