# Cache public HTML, not personal pages

Render a small public catalog when a revision is published. Serve the already-rendered bytes on GET, HEAD and conditional requests; there is no need to run the JSX component for every visit.

The example prebuilds two languages (English and French) and two encodings (identity and gzip). Each representation gets a strong ETag derived from the exact bytes that go over HTTP. A gzip representation has a different tag from its uncompressed counterpart, even though they decode to the same HTML.

```js
const bytes = Buffer.from(await renderToString(Catalog, { locale, revision }));
const etag = '"' + createHash('sha256').update(bytes).digest('hex') + '"';
```

Hash the gzip bytes if sending gzip. Store the representation and its metadata together. Negotiate the variant before evaluating a validator. For matching GET or HEAD conditions, send a standard empty response, not HTML:

```js
return new Response(null, { status: 304, headers: {
    ETag: etag,
    Vary: 'Accept-Language, Accept-Encoding',
    'Cache-Control': 'public, no-cache, no-transform'
} });
```

This is one response branch, not the full conditional request algorithm. The [application](app.mjs) implements the read-only ETag conditions, including weak comparison for If-None-Match, strong If-Match precedence, wildcard and quoted lists. A mismatch returns 200 with the selected current bytes. A failed If-Match returns 412. HEAD returns the same available metadata as GET but no bytes; 304 omits Content-Length and body. Neither calls the renderer. Do not use htmlResponse for 304: it is designed for statuses that permit a body.

## Decide what is cacheable

| Route | Rule |
| --- | --- |
| `/catalog` | Public, no-cache: a stored response must be validated before reuse. |
| `/catalog/v1` | Public, immutable version URL; keep its exact representations when publishing v2. |
| `/private` | Private, no-store; no ETag, generated separately per request. |

The public bytes do not depend on cookies or identity. The private route uses a synthetic viewer label, not authentication, and never enters the catalog map. Do not cache rendered personalized HTML, user-specific state or per-request CSP nonces in a shared public artifact. A wildcard condition still tests existence of a selected representation, even without an ETag; the private route does not expose an identifying validator.

Both public routes use Vary for the language and encoding request fields. The example recognizes exact en/fr and identity/gzip preferences, a wildcard and q weights; it defaults to English and identity when no preferences are sent, and returns 406 when neither supported variant is acceptable. It is not a general language negotiation parser. It ignores dates because no Last-Modified is asserted, and supports only GET/HEAD, not write preconditions, partial ranges or cache eviction.

Real revision identifiers must cover template, content, encoding and configuration changes. Never overwrite an immutable URL with different bytes. If content encoding changes after your validator was generated, recompute or otherwise ensure validator semantics remain correct. The example uses no-transform and precompresses itself; no CDN, proxy or shared cache is tested.

## Try it

From the repository:

```sh
checkout="$PWD"
demo="$(mktemp -d)"
tarball="$demo/$(npm pack --ignore-scripts --pack-destination "$demo" --silent)"
cp "$checkout"/examples/public-cache/{view.tsx,tsconfig.json,app.mjs,server.mjs,verify.mjs} "$demo/"
cd "$demo"
npm init -y
npm pkg set type=module
npm install "$tarball"
npm install --save-dev typescript@5.9.3 playwright@1.64.1
npx tsc -p tsconfig.json
node server.mjs
```

Open the printed URL or use curl -i on it. Copy the quoted ETag into If-None-Match on a second GET, with the same language and encoding preferences. Change language or encoding and the old validator no longer matches. The test publishes revision two in-process; the demo has no HTTP publishing endpoint and its finite artifact map is not a durable production cache.

Stop the manual server and run the verifier:

```sh
node --unhandled-rejections=strict verify.mjs /absolute/path/chrome-headless-shell
```

[Recorded evidence](evidence.json) was repeated byte-for-byte on Node24.24.0, TS5.9.3, Playwright1.64.1 and sandboxed Chrome156.0.8078.4. Actual independent raw HTTP checks confirm 8 distinct encoded representations (two versions × two locales × two encodings), 59 named conditional/status requests including 30 empty 304s, correct HEAD metadata, stale version and variant isolation, two uncached private renders, and a no-JavaScript localized page with escaped text. Public rendering occurs only four times for the two locale builds per revision, not for the tested GETs, HEADs or validations. The browser check verifies rendered content, not browser-cache reuse or intermediary behavior. [Verified official Chrome setup](https://github.com/sathvikc/lume-docs/tree/4f3298e9fe507486d8da382b5fa39c81ab1e68fb/examples/external-docs/rtl-versions).

References: [RFC 9110 entity tags](https://www.rfc-editor.org/rfc/rfc9110.html#section-8.8.3), [conditional requests](https://www.rfc-editor.org/rfc/rfc9110.html#section-13), [304](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.4.5), [RFC 9111 caching and Vary](https://www.rfc-editor.org/rfc/rfc9111.html#section-4.1), [cache directives](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2), [immutable response directive](https://www.rfc-editor.org/rfc/rfc8246.html).
