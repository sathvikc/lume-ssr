# Preserve Set-Cookie across a plain Node HTTP bridge

A Fetch Response can carry multiple Set-Cookie fields. When copying its metadata to a Node HTTP ServerResponse, do not flatten them into an object of strings or join them with commas. Set-Cookie is the special case described by [RFC 9110 §5.3](https://www.rfc-editor.org/rfc/rfc9110.html#section-5.3) and [RFC 6265 §3](https://www.rfc-editor.org/rfc/rfc6265.html#section-3): an Expires value itself can contain a comma.

For a server runtime exposing [Headers.getSetCookie()](https://fetch.spec.whatwg.org/#dom-headers-getsetcookie), copy ordinary fields separately, then send the cookie array through [Node's multiple-header support](https://nodejs.org/download/release/v24.24.0/docs/api/http.html#responsesetheadername-value):

```js
const headers = Object.fromEntries(
    [...response.headers].filter(([name]) => name !== 'set-cookie')
);
if (response.headers.has('set-cookie')) {
    // issuedCookies is the exact array your app built for this response.
    const fields = response.headers.getSetCookie?.() ?? issuedCookies;
    if (!fields?.length) throw new Error('Original Set-Cookie fields required');
    headers['set-cookie'] = fields;
}
res.writeHead(response.status, headers);
```

Keep the original list if the host lacks the server-side accessor. Never try to reconstruct it by splitting a combined string. If only a combined field is available, use a host or adapter that preserves the original fields. Do not infer support from the Node major version: even the two Node 18 builds in this test differ. When the server accepts a standard Response directly, let that server handle its transport metadata and verify its own behavior.

The example uses three fictional preference cookies, one with an Expires comma, another with HttpOnly, and another restricted to /details. Every cookie response is private,no-store; none carries an ETag or any authentication token. Real cookie attributes, authorization, HTTPS/session management and caching policy remain application responsibilities. This is not a cookie parser, authentication recipe or general security claim.

## Reproduce

With Node24, npm, Node18 executables and the official Chrome for Testing headless-shell:

```sh
demo="$(mktemp -d)"
tarball="$demo/$(npm pack --ignore-scripts --pack-destination "$demo" --silent)"
cp examples/node-cookie-bridge/{view.tsx,server.mjs,verify.mjs} "$demo/"
cd "$demo"
npm init -y
npm pkg set type=module
npm install --ignore-scripts --save-exact "$tarball" typescript@5.9.3 playwright@1.64.1
npx tsc --strict --module NodeNext --target ES2022 --jsx react-jsx --jsxImportSource lume-ssr view.tsx
node --unhandled-rejections=strict verify.mjs /absolute/node18.20.8 /absolute/chrome-headless-shell /absolute/node18.12.1
```

The final argument is optional; it covers the older host without getSetCookie. These historical Node versions are compatibility controls, not recommendations to run obsolete runtime versions in production.

## Observed

Three repeat-identical [receipts](evidence.json), actual installed0.7.2, Node18.12.1,18.20.8,24.24.0 and sandboxed Chrome156.0.8078.4/Playwright1.64.1. Each native Response, resolved htmlResponse and sequenceResponse exposes the same metadata and 73B escaped HTML on its host.

| Transfer | Node18.12.1 | Node18.20.8 / 24.24.0 |
| --- | --- | --- |
| Flatten with Object.fromEntries | One combined field | Last field only |
| Original application array | Three separate fields | Three separate fields |
| getSetCookie | Absent; explicit501 control | Three separate fields |

In the tested Chrome browser, the flattened old-host response stored only theme, with the wrong /details path and HttpOnly flag; the flattened newer-host response stored only detail. Neither sent the two intended root cookies on the next root request. Both correct strategies preserve all three and the intended path/HttpOnly/SameSite metadata; actual subsequent root and /details requests carry the appropriate preferences. These are observations of this browser, not client parsing guarantees for malformed cookie fields.

Per run, 27 GET, 27 HEAD and 27 independent raw HEAD cases cover the three constructors, hosts and transfer strategies. The 24 successful GET bodies agree exactly; all HEAD payloads are empty and start no rendering. The unsupported modern strategy on the old host fails before rendering. Sixteen JavaScript-disabled browser contexts verify real cookie storage and follow-up HTTP requests. The fixture buffers these tiny deterministic bodies so header semantics are not confused with transport: in a separate direct adapter control, Node18.12.1's Readable.fromWeb pipeline failed with ERR_STREAM_PUSH_AFTER_EOF on both native Response and resolved HTML, but not ordered response; the two newer tested builds passed all three. That is a host adapter observation, not a renderer-specific issue or streaming portability guarantee.

The runtime and declarations are unchanged. The original tested package SHA256 is `4d282ffbe3a6c80df3d44ef5b5d6480aae2446ed0333bc80352df7f61addd583`. For public deterministic HTML and conditional requests, see the separate [public catalog example](../public-cache/README.md); do not put private preference/session responses in its shared representation map.
