# Stream an ordered report on Bun or Deno

Both native servers accept a standard Response. Lume SSR's renderSequence keeps the results ordered and escapes text. It needs no browser script or server-specific adapter.

```js
import { h, raw, renderSequence } from 'lume-ssr';

function handler(req) {
    const headers = {
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': "default-src 'none'; script-src 'none'"
    };
    if (req.method === 'HEAD') return new Response(null, { headers });
    return new Response(renderSequence(async function* (signal) {
        yield raw('<h1>Stock</h1><ul>');
        for await (const item of loadItems(signal)) yield h('li', null, item.name);
        yield raw('</ul><p>Complete</p>');
    }, { signal: req.signal }), { headers });
}
```

Here `loadItems(signal)` is your application's cancellable async source. Pass its signal to data reads and release resources in `finally`. Use raw only for fixed trusted markup; dynamic names are escaped by JSX or h.

Start the native server with `Bun.serve({fetch: handler})` or `Deno.serve(handler)`. This example is not a data layer, HTTP router or guarantee that a remote client received the whole report.

## What actually happens on the wire

The same installed 0.5.1 package produced an identical 227-byte complete document on Bun 1.5.0 and Deno 2.9.10 (both request-abort modes). A separate Node HTTP client received the heading before any row was released. Releasing row two first did not put it ahead of row one. With Chrome JavaScript disabled and script-src none, the heading was visible while there were zero rows, then all three rows appeared in order, with tag-looking text still literal.

| Situation | Bun 1.5.0 | Deno 2.9.10 |
| --- | --- | --- |
| Failed prerequisite before Response creation | 503 | 503 |
| Iterator fails before first HTML | Connection reset; no HTTP status | 202, empty incomplete body |
| Iterator fails after shell and first row | 202, incomplete body | 202, incomplete body |
| Disconnect with cooperative source | One iterator return and cleanup | One iterator return and cleanup |
| Successful report | No iterator return or work abort | No iterator return or work abort |

**Do not rely on a stream failure to set an HTTP status.** Check fatal prerequisites before returning the Response. Once a body starts, a failure cannot reliably turn it into a different status. In this fixture late failures omitted the completion footer and the independent HTTP client marked the response incomplete.

Forward req.signal even though both tested hosts also cancelled the body upon disconnect without forwarding it. Other adapters may behave differently. Deno's default legacy behavior aborts request.signal after success too; `--unstable-no-legacy-abort` avoids that on this release. Its info.completed resolved even for intentionally incomplete responses. Neither is proof that the client received every byte. The renderer stops listening after normal iterator exhaustion, so legacy success abort did not abort its work signal.

The native server was already asking for the next gated item when the client read the shell. A Web Stream's demand does not mean one network packet per item or that no transport buffers exist. No production latency, memory or cross-browser claims.

## Reproduce the recorded checks

From the repository, with Node, Bun, Deno and the verified official Chrome executable installed:

```sh
checkout="$PWD"
demo="$(mktemp -d)"
tarball="$demo/$(npm pack --ignore-scripts --pack-destination "$demo" --silent)"
cp "$checkout"/examples/native-sequence/{server,verify}.mjs "$demo/"
cd "$demo"
npm init -y
npm pkg set type=module
npm install "$tarball"
npm install --save-dev playwright@1.64.1
node --unhandled-rejections=strict verify.mjs /absolute/bun /absolute/deno /absolute/chrome-headless-shell
```

[Recorded evidence](evidence.json) was reproduced twice byte for byte on Node24.24.0, actual Bun1.5.0, Deno2.9.10 and sandboxed Chrome156.0.8078.4. The test uses only loopback and synthetic data. Its gate/control routes and retained counters are test fixtures, not production endpoints. Expected host error logs are included. Native TSX, direct Fetch, progressive swaps and six subpath checks also passed via `scripts/check-portability.mjs`; the new browser test specifically covers script-free ordered output.

Official runtime packages: [Bun binary](https://registry.npmjs.org/@oven/bun-linux-x64/-/bun-linux-x64-1.5.0.tgz) SHA512 base64 `D42dKQKqEJGGJ7ECSHkF8BV2M/nTP6ZJPr1p1ph3LHo79R4WPicLRDewd9O7yLRnExExNmr033YebWE8INHAPg==`; [Deno binary](https://registry.npmjs.org/@deno/linux-x64-glibc/-/linux-x64-glibc-2.9.10.tgz) SHA512 base64 `Tb1+MxuGrPT3T7E+tiG0C9W/hbgakzvbkJHI9xPEWlmafODo8S+3FSHxpAQcrXG67/MCpTpB2TR6Lye1xT9S/w==`. Both matched registry integrity before extraction. [Verified Chrome setup](https://github.com/sathvikc/lume-docs/tree/4f3298e9fe507486d8da382b5fa39c81ab1e68fb/examples/external-docs/rtl-versions).

References: [Bun HTTP server](https://bun.com/docs/runtime/http/server), [Bun streams](https://bun.com/docs/runtime/streams), [Deno HTTP server](https://docs.deno.com/runtime/fundamentals/http_server/), [Deno request abort behavior](https://docs.deno.com/runtime/reference/deno_serve_legacy_abort/).

## Direct cursor composition (0.7.0)

Use sequenceResponse when the data source already exposes a cursor with next and return, rather than wrapping that cursor in another generator. This newer API can write the opening markup before acquiring a cursor and call its return method on cancellation while a read is pending.

```js
import { h, raw, sequenceResponse } from 'lume-ssr';

function handler(req) {
    const headers = { 'content-security-policy': "default-src 'none'; script-src 'none'" };
    if (!['GET', 'HEAD'].includes(req.method)) return new Response(null, {
        status: 405, headers: { Allow: 'GET, HEAD' }
    });
    // Check any fatal prerequisites before either GET or HEAD.
    if (req.method === 'HEAD') return new Response(null, {
        headers: { ...headers, 'content-type': 'text/html; charset=utf-8' }
    });
    return sequenceResponse(openItems, {
        signal: req.signal,
        before: () => raw('<h1>Stock</h1><ul>'),
        render: item => h('li', null, item.name),
        after: () => raw('</ul><p>Complete</p>'),
        headers
    });
}
```

Here openItems is application-owned and receives the renderer's cooperative work signal. Its iterator must release resources on normal exhaustion or return; pending reads must handle signal abortion. Check authorization, HTTP methods and prerequisites before creating the streaming response. Bun and Deno can return the Response directly from their native handlers. For Node's HTTP server, use an adapter that forwards disconnects and propagates a fatal committed stream error; the fixture uses Readable.fromWeb and pipeline.

The new direct-cursor comparison uses the same source and HTML renderer in sequenceResponse and an explicit native ReadableStream control with highWaterMark zero. Both run through identical per-host HTTP paths. This tests lifecycle portability, not a performance race, general server adapter or production cursor implementation.

Reproduce separately from the historical 0.5.1 fixture:

```sh
demo="$(mktemp -d)"
tarball="$demo/$(npm pack --ignore-scripts --pack-destination "$demo" --silent)"
cp examples/native-sequence/{direct-server,verify-direct}.mjs "$demo/"
cd "$demo"
npm init -y
npm pkg set type=module
npm install --ignore-scripts --save-exact "$tarball" playwright@1.64.1
node --unhandled-rejections=strict verify-direct.mjs /absolute/bun /absolute/deno /absolute/chrome-headless-shell
```

The tests run on the Node executable invoking the verifier, and the exact Bun 1.5.0 and Deno 2.9.10 binaries described above (Deno with both abort modes). The controlled task routes and retained state are for testing only. They must not be exposed to users.

Three fresh runs on Node 24.24.0, Bun 1.5.0 and Deno 2.9.10 (legacy and no-legacy abort) passed both implementations. Every host-side direct-reader control acquired zero cursor on an unread response or a cancelled shell-only response. Over HTTP, the server requested the first gated row as soon as the shell was consumed by the transport. Releasing row two first produced no row until row one was released. All complete small responses were 194 bytes, byte-identical to buffered output. All 24 Chrome 156.0.8078.4 navigations with JavaScript disabled displayed the heading before any row, then the three escaped rows in order with no script or injected image.

On a paused identity HTTP reader with 256 synthetic 64 KiB rows, the observed producer sample was 62–96 rows across the 24 host/mode runs; all resumed to the exact 16,779,631-byte output. This is a paused-socket sample, not a fixed buffer bound, performance ranking or production guarantee. All 48 client disconnect tests (with and without forwarding the request signal) cancelled the held read and invoked return/release/work abort once before any gate release. Normal EOF released once without return or work abort. Late failures retained 202 but produced incomplete responses without the footer, and did not prevent another request. Only Deno legacy aborted request.signal after normal success. The native Web Stream control matched those lifecycle results; no uniqueness claim.

[Run 1](direct-evidence/run1.json), [run 2](direct-evidence/run2.json), [run 3](direct-evidence/run3.json). Actual installed 0.7.0 archive SHA256 `163be612666e202a35b6dc229440340c34742ece40a5516f56a59ac2c1168737`. The package itself is unchanged. No promise that another transport notices a disconnected client promptly, that uncooperative reads stop, or that a browser received every byte.
