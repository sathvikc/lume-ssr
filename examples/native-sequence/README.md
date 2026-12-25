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
npm pack --ignore-scripts --pack-destination "$demo"
cp "$checkout"/examples/native-sequence/{server,verify}.mjs "$demo/"
cd "$demo"
npm init -y
npm pkg set type=module
npm install ./lume-ssr-0.5.1.tgz
npm install --save-dev playwright@1.64.1
node --unhandled-rejections=strict verify.mjs /absolute/bun /absolute/deno /absolute/chrome-headless-shell
```

[Recorded evidence](evidence.json) was reproduced twice byte for byte on Node24.24.0, actual Bun1.5.0, Deno2.9.10 and sandboxed Chrome156.0.8078.4. The test uses only loopback and synthetic data. Its gate/control routes and retained counters are test fixtures, not production endpoints. Expected host error logs are included. Native TSX, direct Fetch, progressive swaps and six subpath checks also passed via `scripts/check-portability.mjs`; the new browser test specifically covers script-free ordered output.

Official runtime packages: [Bun binary](https://registry.npmjs.org/@oven/bun-linux-x64/-/bun-linux-x64-1.5.0.tgz) SHA512 base64 `D42dKQKqEJGGJ7ECSHkF8BV2M/nTP6ZJPr1p1ph3LHo79R4WPicLRDewd9O7yLRnExExNmr033YebWE8INHAPg==`; [Deno binary](https://registry.npmjs.org/@deno/linux-x64-glibc/-/linux-x64-glibc-2.9.10.tgz) SHA512 base64 `Tb1+MxuGrPT3T7E+tiG0C9W/hbgakzvbkJHI9xPEWlmafODo8S+3FSHxpAQcrXG67/MCpTpB2TR6Lye1xT9S/w==`. Both matched registry integrity before extraction. [Verified Chrome setup](https://github.com/sathvikc/lume-docs/tree/4f3298e9fe507486d8da382b5fa39c81ab1e68fb/examples/external-docs/rtl-versions).

References: [Bun HTTP server](https://bun.com/docs/runtime/http/server), [Bun streams](https://bun.com/docs/runtime/streams), [Deno HTTP server](https://docs.deno.com/runtime/fundamentals/http_server/), [Deno request abort behavior](https://docs.deno.com/runtime/reference/deno_serve_legacy_abort/).
