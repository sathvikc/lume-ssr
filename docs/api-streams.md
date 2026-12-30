# Streams and Fetch

Return Fetch responses and stream independent slow regions. See [API overview](api-reference.md).

## `renderToStream(component, props?, options?)`

Return a web stream of HTML bytes (`ReadableStream<Uint8Array>`). Consume it with `new Response(stream)` on tested Fetch runtimes (Node, Deno, Bun), or `Readable.fromWeb(stream)` on Node. See [runtime portability](portability.md). Pass a component **function** so `Suspense` boundaries can register with the render.

### Node HTTP streaming

For a Node HTTP handler with a `Page` component, handle both synchronous render errors and rejected streams. A bare `.pipe(res)` leaves source errors unhandled and can terminate the server.

```javascript
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { renderToStream } from 'lume-ssr';

export async function sendPage(req, res) {
    try {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        const stream = renderToStream(Page, { url: req.url });
        await pipeline(Readable.fromWeb(stream), res);
    } catch (error) {
        console.error('Page delivery failed', error);
        if (res.destroyed) return;
        if (res.headersSent) res.destroy();
        else res.writeHead(500).end('Rendering failed');
    }
}
```

Node's [pipeline](https://nodejs.org/api/stream.html#streampipelinesource-transforms-destination-callback) tears down the streams on failure or disconnect. The socket may already be closed when the catch block runs. Await `renderToString` before sending a response if you need a reliable error status. To stop your own work on disconnect, also give it an application signal. The [Express example](https://github.com/sathvikc/lume-ssr/blob/main/examples/express-http/README.md) shows an alternative first-chunk reader that preserves a clean error response when the shell fails before output. Its [compression check](https://github.com/sathvikc/lume-ssr/blob/main/examples/express-http/README.md#streaming-behind-compression) shows why receiving headers or gzip bytes does not prove that a client received the HTML shell. The [real reverse-proxy check](https://github.com/sathvikc/lume-ssr/blob/main/examples/express-http/proxy.md) also demonstrates intentional buffering and the optional RFC 10036 `Incremental: ?1` response header. This requests incremental forwarding; supporting intermediaries can refuse it, and Lume SSR never adds it automatically.

Fastify 5.12 accepts a Fetch Response directly: `reply.send(htmlResponse(Page, { signal: request.signal }))`. See the [Fastify example](https://github.com/sathvikc/lume-ssr/blob/main/examples/fastify-http/README.md) for CSP, response cancellation and hook metadata.

### Preserve repeated Set-Cookie fields

When adapting a Fetch Response to plain Node HTTP, do not flatten Set-Cookie into Object.fromEntries(response.headers) or split its combined string on commas. Copy ordinary headers separately and pass the original cookie fields as an array to Node. Use the server-side `response.headers.getSetCookie()` if available; otherwise retain the exact array your application issued for that response. Do not infer accessor support from the Node major version.

See the [actual Node cookie bridge](https://github.com/sathvikc/lume-ssr/blob/main/examples/node-cookie-bridge/README.md), including raw HTTP and browser checks on two Node 18 builds and Node 24. Cookie and cache policy remain application-owned; a private preference or session response is not a shared public artifact.

### Reuse typed options

Import `StreamOptions` for shared signal, nonce and progressive settings. `HtmlResponseOptions<Props>` also accepts standard ResponseInit fields and requires props when the component does.

```ts
import { h, htmlResponse, type HtmlResponseOptions } from 'lume-ssr';

type Props = { title: string };
const Page = ({ title }: Props) => h('h1', null, title);

export function report(options: HtmlResponseOptions<Props>) {
    return htmlResponse(Page, options);
}
```

Call `report({ props: { title: 'Stock' }, progressive: false })`. Omitting required props is still a type error. For a component that accepts an empty object, options and props are optional.

## `renderSequence(open, options?)`

Stream a finite ordered iterator without client swap scripts. The synchronous factory returns a synchronous or asynchronous iterator (including ordinary and async generators) and receives a cooperative AbortSignal.

```js
import { h, raw, renderSequence } from 'lume-ssr';

function report(openRows, signal) {
    return renderSequence(async function* (work) {
        yield raw('<table><tbody>');
        for await (const row of openRows(work)) {
            yield h('tr', null, h('td', null, row.name));
        }
        yield raw('</tbody></table>');
    }, { signal });
}
```

Return the stream in a native Response with your HTML content type and CSP, or use [sequenceResponse](#sequenceresponseopen-init). The factory starts on demand, and each pull awaits at most one iterator result and renders its entire child fragment. Text is escaped like ordinary JSX children; use `raw()` only for trusted HTML, such as the fixed document delimiters above. An iterable that is not itself an iterator can return its `[Symbol.iterator]()` or `[Symbol.asyncIterator]()` explicitly. Pass a factory, not an already opened cursor or a promise of a cursor. No HTML parser or automatic fragment validation is added.

- Pass the cooperative signal to your data source. Reader cancellation aborts it and waits for the acquired iterator's `return()`; external abort or a rendering error errors the body first, then starts cleanup. Cleanup rejection reaches explicit cancellation; a secondary cleanup error is logged without replacing the primary read error. Discarded native promises in accessible own data values are observed on a best-effort basis without invoking an unused value accessor.
- UTF-8 encoding follows the concatenated fragments: a trailing UTF-16 leading surrogate is held until the next nonempty rendered fragment or normal exhaustion. Ordinary fragments keep their chunk boundaries; a high-surrogate-only fragment can emit an empty chunk, and an unmatched surrogate at successful EOF emits a final replacement character. Abort/error/cancel discards it. This does not validate HTML or grapheme boundaries.
- Synchronous iterators are called directly. A synchronous database query or other CPU-bound next() can block the event loop; cancellation cannot interrupt it. Use cooperative asynchronous I/O when that matters.
- No prefetch by this helper. It does not bound the size of an individual resolved fragment, an eager producer, or the network/adapter buffers. If a producer ignores its signal or a generator is waiting on an unfinished `next()`, cleanup may not complete promptly.
- A yielded Suspense element resolves in place rather than generating swaps. Validate status and critical setup before sending a body. Emit a completion footer only after successful exhaustion.
- To map data records without a wrapping generator, supply `render(value, signal)`. A lazy `before(signal)` renders an opening fragment on the first read, before acquiring the iterator. A lazy `after(signal)` renders a closing fragment only after normal iterator exhaustion. All three callbacks use the same child escaping and cooperative signal. They can return promises, arrays, elements or text; use `raw()` only for fixed trusted delimiters. The source is directly returned on premature stop; an exhausted iterator is not returned if the closing fragment fails. No callback is evaluated for an unread or pre-aborted stream.
- A generator wrapping another cursor is responsible for its own resource cleanup, including custom next failures. See the [measured generator comparison](https://github.com/sathvikc/lume-ssr/blob/main/bench/sequence/README.md) and the [low-level ordered report](../examples/ordered-report/README.md) for explicit stream control.

## `sequenceResponse(open, init?)`

Return an ordered stream as a native Fetch Response, with a default HTML content type. A data cursor can stay independent of the view:

```tsx
import { raw, sequenceResponse } from 'lume-ssr';

type Row = { name: string };

export function report(request: Request, openRows: (signal: AbortSignal) => AsyncIterator<Row>) {
    const headers = {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'content-security-policy': "default-src 'none'"
    };
    // Validate inputs, permission and status-critical setup before this point.
    if (request.method === 'HEAD') return new Response(null, { headers });
    if (request.method !== 'GET') return new Response(null, { status: 405 });

    return sequenceResponse(openRows, {
        before: () => raw('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Stock</title></head><body><ul>'),
        render: row => <li>{row.name}</li>,
        after: () => raw('</ul><p>Report complete.</p></body></html>'),
        signal: request.signal,
        headers
    });
}
```

The mapper's row type is inferred from the iterator factory. `SequenceOptions<Row>` and `SequenceResponseOptions<Row>` are available to type reusable options; a mapper is required for source values that aren't renderable children. Omit it when the iterator already yields elements or text. The factory can return either Iterator or AsyncIterator. The mapper receives exactly the yielded value, even if it is a promise. Like a native map callback, it owns that input: return or await its promise, or attach a rejection handler immediately if it will be ignored or consumed later. Without a mapper, promise children resolve normally. If a mapper synchronously aborts or cancels the stream, the renderer observes abandoned native promises in both its input and output on a best-effort basis. It does not inspect ordinary successful mapper inputs or start unused lazy thenables. A plain array is not an iterator; return its .values() or use a generator.

Like [htmlResponse](#htmlresponsecomponent-init), the helper validates native Response metadata before creating the stream, preserves an explicit content type, and rejects statuses 204, 205 and 304. Use a bodyless native Response for those statuses or HEAD. The request method, status, CSP, routing and transport remain your responsibility. There are no progressive swaps, generated scripts or automatic HTML parser checks.

The source is opened only after the opening fragment has been demanded and the next read arrives. The completion callback runs once when the cursor returns done, not on cancel, failure or an abort while reading. If the completion callback itself fails, the body fails; the cursor was already exhausted. A late failure cannot change a committed status. A finite report should include a visible completion marker, and the adapter must propagate errors and disconnects. Output demand is not a guarantee about network buffering.

### Use an ordinary iterator directly

For an in-memory list or synchronous cursor, no async generator wrapper is needed.

```js
import { h, raw, sequenceResponse } from 'lume-ssr';

const rows = ['Tea & coffee', 'Filter <fine>'];
const response = sequenceResponse(() => rows.values(), {
    before: () => raw('<ul>'),
    render: name => h('li', null, name),
    after: () => raw('</ul>')
});
// <ul><li>Tea &amp; coffee</li><li>Filter &lt;fine&gt;</li></ul>
```

For a cursor that owns a resource, close it from its return() or a generator's finally block. Opening happens only when a row is demanded, not when the Response is constructed. Closing a synchronous cursor cannot cancel a blocking operation in progress.

### Prepare a few rows concurrently

Keep I/O concurrency in the iterator, not the renderer. When a report needs several independent detail reads, a small application-owned window can overlap them without issuing every request up front. For a finite list of authorized IDs, use the [ordered window example](https://github.com/sathvikc/lume-ssr/blob/main/examples/ordered-window/README.md) with an abort-aware `loadDetails(id, signal)`:

```js
import { h, raw, sequenceResponse } from 'lume-ssr';
import { orderedWindow } from './rows.mjs'; // Application code from the example.

function report(ids, loadDetails, signal) {
    return sequenceResponse(work => orderedWindow(ids, loadDetails, work, 3), {
        signal,
        before: () => raw('<ol>'),
        render: row => h('li', null, row.name),
        after: () => raw('</ol><p>Report complete.</p>')
    });
}
```

The sample overlaps at most three pending row loads/results, including completed results waiting for their turn. It starts on the first iterator read, refills only on the next read, observes rejections as soon as each task starts, and yields values in input order. A failed row stops the report when its turn arrives; later results are discarded. The cursor cancels outstanding work and waits for it to settle in its own cleanup. Your loader must cooperate; a noncancelable operation can delay cleanup. The larger the window, the more work may finish or be abandoned ahead of output.

Choose the limit for your actual service or pool. Prefer a join or batch read when available. This example bounds a count within one report, not total request concurrency, bytes, data snapshots, network buffering or connection usage. No renderer option changes how many application tasks you start.

## `Suspense`

Show temporary content while a slow component loads. In progressive streaming, the browser receives the fallback first, then an inline script replaces it with the finished HTML.

```jsx
<Suspense fallback={<p>Loading…</p>} onError={(err) => <p>Failed</p>}>
  <SlowComponent />
</Suspense>
```

- Inside `renderToString` (or with fully sync children) it is transparent — content renders in place.
- Without `onError`, a failed registered progressive boundary keeps its fallback and the error is logged when read. A buffered or otherwise unregistered boundary instead propagates rejection.
- The fallback must be synchronous. An `onError` result is rendered like a child. Return an element for markup. Strings are escaped.
- Boundaries register only during synchronous root evaluation. After an `await`, they resolve in place. The shell waits for all work outside boundaries.
- Inline swap scripts bypass element plugins. The temporary div must be valid in its parent and be in the ordinary live document DOM. Do not use it directly among rows, list items, options, paragraph text, native SVG/MathML children or inside an authored inert `<template>`. Keep the structural parent stable: put Suspense inside a table cell or list item, or suspend the whole paragraph, chart or equation from a flow container. Ordinary HTML flow inside SVG `foreignObject` can also host a boundary. Use the buffered path when placement is unsuitable or scripts are unavailable.
- During synchronous progressive composition, normal children of select, option, optgroup, textarea, title, script, style, template, iframe, xmp, noembed, noframes, noscript and plaintext make `renderToStream` and `htmlResponse` throw a `TypeError` synchronously, before any output, instead of emitting an unusable shell. This is a conservative guard, not an HTML parser. It does not validate raw markup, table/p/foreign-content insertion modes or elements assembled after the registration window. Plain promise children and resolved streams still render normally.
- Reserve `data-lume-boundary`, `data-lume-chunk` and `window.$lume` for the renderer. Use one progressive stream per document. Insert each marker once, unchanged; reusing the same emitted boundary errors the body. A nested result waits until its marker is sent. A failed parent can therefore finish without waiting for hidden children. Swapping a fallback retires boundaries still active inside it.
- To buffer a subtree inside a stream, pass a function to `renderToString`; markup you evaluated earlier may have registered on the outer stream. The result is trusted serialized HTML, not an element. The recipe below keeps the explicit trust boundary when using it as a child.

### Keep request-specific context explicit

Pass request-specific values (such as the authorized tenant, locale and request ID) through props or a closure, including in error recovery. Registered progressive recovery runs when the body is read; it can run outside the handler's ambient async context.

```tsx
function Page({ context }: { context: RequestContext }) {
    return <Suspense fallback={<p>Loading…</p>}
        onError={() => <p>{messageFor(context.locale)}</p>}>
        <Report context={context} />
    </Suspense>;
}
```

Pass the same captured context to your data access layer. Do not use ambient context alone to choose tenant-specific data. No Node-specific context mechanism is required by the renderer.

If your existing Node application must use AsyncLocalStorage, bind the recovery callback **and await lazy work inside it**. A bound callback that returns a bare lazy thenable may be unwrapped in the reader's scope instead.

```ts
import { AsyncLocalStorage } from 'node:async_hooks';

const onError = AsyncLocalStorage.bind(async error => {
    const text = await loadRecoveryMessage(error);
    return h('p', null, text);
});
```

Create the bound callback inside the request scope. See the [actual concurrent HTTP probe](https://github.com/sathvikc/lume-ssr/blob/main/examples/fastify-http/README.md#request-context) for the Node 24 behavior and reproduction. This is not a guarantee about every framework or runtime.

### Stream policy

Neither buffered rendering nor progressive Suspense automatically streams rows from an iterator in order. Use `sequenceResponse` for a Fetch response or `renderSequence` for ordered resolved fragments from a cooperative iterator, or the [low-level ordered report recipe](../examples/ordered-report/README.md) for explicit custom-cursor lifetime.

`renderToStream(Page, props, { progressive: false })` (or `htmlResponse(Page, { props, progressive: false })`) disables progressive boundary registration for the component function. Suspense becomes transparent; the output is one fully resolved chunk, with no renderer-generated scripts or markers. User-authored HTML and scripts remain as authored. A rejected boundary without a recovery rejects the buffered body rather than leaving a fallback. To decide the HTTP status before sending headers, await `renderToString` first.

Use this path for `script-src 'none'`, disabled JavaScript, or when the temporary div would be misplaced or removed by the HTML parser (including table rows, select options and SVG). A browser may move or drop invalid markers even if scripts are allowed. An authored `<template>` has inert contents that are not swap destinations in the live document: put resolved HTML there with buffered rendering if it will be cloned later.

For a mixed page, buffer a restricted subtree and suspend its *whole* valid flow container. The conversion to `raw` below only trusts HTML produced by the escaping renderer, never an input string:

```js
import { h, raw, renderToString, htmlResponse, Suspense } from 'lume-ssr';

function Inventory({ items }) {
    const table = Promise.resolve(renderToString(() =>
        h('table', null, h('tbody', null,
            items.map(async item => h('tr', null, h('td', null, await item)))
        ))
    )).then(raw);
    return h('main', null,
        h('h1', null, 'Inventory'),
        h(Suspense, { fallback: h('p', null, 'Loading inventory') }, table)
    );
}

const response = htmlResponse(Inventory, { props: { items: ['A&B', Promise.resolve('<Seasonal>')] } });
```

The heading and valid fallback arrive first; the entire table follows with its rows already resolved. Use buffered rendering for the complete page when scripts cannot execute.

For a nonce-based CSP, pass the fresh server-generated nonce directly: `htmlResponse(Page, { props, nonce, headers: { 'content-security-policy': "script-src 'nonce-" + nonce + "'" } })`. Every generated swap script gets the escaped nonce attribute. Generate a new unpredictable CSP nonce for each response and choose matching policy headers; the renderer neither creates a nonce nor changes CSP. Never derive the nonce or header from untrusted input. Pass the same request nonce to any of your own scripts separately. A missing or wrong nonce still leaves fallbacks under nonce-restricted CSP. A nonce does not authorize scripts under `script-src 'none'` or make restricted HTML contexts valid. If styles are also prohibited, the temporary div's inline display style may be blocked; use buffering when its layout matters.

The current built-in nonce swaps also worked under `require-trusted-types-for 'script'; trusted-types 'none'` in the tested Chrome build without creating a Trusted Types policy. The swap moves parsed template nodes rather than assigning an HTML string. See the [actual Trusted Types example](https://github.com/sathvikc/lume-ssr/blob/main/examples/trusted-types/README.md) for independent enforcement-negative controls, explicit style-attribute policy and script-free alternatives. This does not sanitize server markup, authorize application-owned DOM sinks or guarantee support in other browsers.

A policy such as `script-src 'self'` also blocks the renderer's inline swap scripts unless the policy separately authorizes them. Use `progressive: false` if inline scripts cannot be allowed. An [external swap script experiment](https://github.com/sathvikc/lume-ssr/blob/main/examples/external-csp/README.md) worked under that policy in one browser, but is not a supported API; a delayed external asset can hold up subsequent parsing.

### Editable forms

Use native HTML initial values: children for textarea, selected on each option, checked on an input. Unlike React's controlled form props, the renderer does not manage current values. Keep fields out of a pending boundary if users can edit them before its replacement arrives.

```jsx
<main>
  <form action="/preview" method="post">
    <textarea name="note">{note}</textarea>
    <button type="submit">Preview</button>
  </form>
  <Suspense fallback={<p>Checking availability…</p>}>
    <Availability />
  </Suspense>
</main>
```

If choices themselves must load, suspend the whole select within a valid flow container and show a non-editable fallback, or wait for the choices before sending the form. A swap replaces DOM nodes; it does not preserve their live values or focus. See the [native form example](https://github.com/sathvikc/lume-ssr/blob/main/examples/express-http/README.md#keep-editable-controls-outside-a-pending-swap).

### Stream lifecycle

`options.signal` accepts an AbortSignal. The same option goes directly on `htmlResponse` init. The renderer never adds props to the component.

```js
export function handle(req) {
    const { signal } = req;
    return htmlResponse(Stock, { signal, props: { signal } });
}

async function Stock({ signal }) {
    const response = await fetch('https://example.org/stock', { signal });
    return h('p', null, await response.text());
}
```

- **Start and failure.** The component function runs immediately. A synchronous throw there still throws to the caller. A rejected root or a throwing or rejected boundary recovery errors the body. Already sent headers and bytes cannot be recalled. Buffer first if HTTP status depends on success.
- **Stop.** A pre-aborted signal skips the component function. Abort errors outstanding and future reads with `signal.reason`. Use `await reader.cancel()` to close quietly, or `await response.body.cancel()` on an unlocked body. Releasing a lock leaves the stream live. Arrange for your server adapter to forward disconnects. Reader cancellation cannot abort a caller's signal. For a pre-aborted signal, invalid stream options or an unused Suspense fallback (including a synchronous failure during its child rendering), cleanup observes native promises without starting lazy thenables or reading skipped array getters. The same applies when a root component synchronously aborts before returning, or a registered progressive recovery aborts or cancels the stream before returning its result. This does not interrupt code already running, including a promise created earlier or eager JSX children. See the [lazy query verification](https://github.com/sathvikc/lume-ssr/blob/main/examples/express-http/README.md#skip-cancelled-lazy-work).
- **Demand.** Read to completion or cancel. The source waits for a read before encoding each chunk, invoking a registered progressive boundary's recovery or logging its visible error. One read can start several async recoveries so a slow one cannot block siblings. A Suspense outside that registration window, including a root buffered stream or a nested `renderToString` call, follows the normal promise handling: its `onError` can start before a read or after cancellation or abort. Pass an application signal and check it in the handler when recovery work must stop; the renderer only controls its own output and registered progressive recoveries. Eager component work and resolved strings can still take space proportional to the whole render. There is no byte or concurrency limit. Adapters, tees and clients may buffer further.
- **Isolation.** Pass request data as props or closures. Register stateless plugins at startup. Nested streams start their own marker sequence. Calling the buffered renderer with a function suspends registration for that call.

## `htmlResponse(component, init?)`

Return a Fetch `Response` with `text/html; charset=utf-8` headers for Fetch-based handlers. Tested directly on Node, Deno and Bun; see [runtime portability](portability.md). Streams Suspense boundaries by default. `init` accepts everything `ResponseInit` does, plus `props`, [`signal`](#stream-lifecycle), [`progressive` and `nonce`](#stream-policy).

```javascript
export default {
  fetch: (req) => htmlResponse(Page, { props: { url: req.url } })
};
```

Both `htmlResponse` and `sequenceResponse` read `headers`, `status` and `statusText` from the supplied options, including class getters and non-enumerable properties. Passing an existing `Response` copies its metadata without reading its body. When replacing a body, select headers appropriate for the new HTML. An upstream `Content-Type` is copied too, so a `text/plain` response stays `text/plain`; an upstream `Content-Length` or `Content-Encoding` may no longer apply.

Only `status`, `statusText` and `headers` are forwarded to the new `Response`. Platform-specific init fields, such as Cloudflare's `cf`, are ignored. When you need them, build the response yourself: `new Response(renderToStream(Page, props), { headers, cf })`.

Response metadata is validated before the renderer starts the component. The status must be 200–599, and `statusText` must be empty or a valid [HTTP reason phrase](https://www.rfc-editor.org/rfc/rfc9112.html#section-4). A status of 204, 205 or 304 cannot contain HTML; use `new Response(null, { status, headers })` instead. For HEAD, return a bodyless response with the appropriate GET representation headers before calling the renderer. The router owns method handling and cache policy. See the [Hono integration example](https://github.com/sathvikc/lume-ssr/blob/main/examples/fetch-hono/README.md).
