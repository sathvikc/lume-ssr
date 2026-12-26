# Safety and errors

Lume SSR escapes element text and attribute values. It is not a sanitizer or a security framework.

## Where text is safe

```js
import { h, Fragment, renderToString } from 'lume-ssr';

const text = '<strong>not markup</strong>';
console.log(await renderToString(h('p', null, text)));
console.log(await renderToString(h(Fragment, null, text)));
```

Both render the supplied text as text rather than HTML. Use the fragment form when no wrapper is needed.

Root strings, including resolved promises of strings, are trusted HTML. Never put untrusted input directly there. The same rule applies to `raw()`, `dangerouslySetInnerHTML` and string slots in `renderDocument`. The [wrapper-free text recipe](docs/api-rendering.md#render-untrusted-text-without-a-wrapper) shows how Fragment works with async text, HTML responses and document slots. Ordered sequence yields already escape plain text.

## What the application must validate

- Choose tag and attribute names in application code.
- Validate URLs, CSS, event code and iframe `srcdoc` before using them. Character escaping is not validation.
- Use `serializeState()` for JSON embedded in a page. Never serialize secrets.
- Register and remove process-global plugins as application setup, not per request.

The [security model](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/SECURITY.md) and [API reference](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/api-reference.md) describe these boundaries in more detail.

## Handle failures before sending headers

When the status depends on successful rendering, await `renderToString` before sending the response. A stream can fail after headers have been sent, so it cannot always change its status.

Forward the caller's abort signal to the renderer and separately to your own cancellable application work. Canceling a stream does not automatically cancel arbitrary promises. See [stream lifecycle](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/api-streams.md#stream-lifecycle) for the cancellation contract and [runtime portability](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/portability.md) for host-specific observations.
