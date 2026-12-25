# Fastify: send the Response directly

Use Fastify's native support for a Fetch `Response`. No conversion to a Node stream or Lume.js is needed. The fixture uses Fastify 5.12.10 and Node 24.

```tsx
app.get('/report', (request, reply) => {
    const nonce = randomBytes(18).toString('base64');
    return reply.send(htmlResponse(Page, {
        props: { signal: request.signal },
        signal: request.signal,
        nonce,
        headers: {
            'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'`
        }
    }));
});
```

`Page` is an unevaluated component function. Give every data loader the same request signal so it can stop cooperatively. The runnable example also combines it with a response-close signal: this stops outstanding sibling work if the response fails before output or closes early.

## Run

From the repository checkout:

```sh
tarball="$(pwd)/$(npm pack --silent)"
cd examples/fastify-http
npm ci --ignore-scripts
npm install --no-save --offline --ignore-scripts "$tarball"
npm run build
npm start
```

Open http://127.0.0.1:8000/report. Two status regions load independently. Open /buffered for the same page without swap scripts. Both use fictional data.

```sh
npm run verify
```

This verifier uses actual loopback HTTP, not Fastify's in-process injection API.

## What Fastify handles

- Sends an unlocked `Response` directly, including its status and headers. Do not consume or lock its body before sending.
- Before the first byte, a render error can still reach Fastify's error handler. In this example it returns a generic 500. After the shell, recovery can replace a failed region; a fatal failure ends the already-started response.
- Waits for the underlying response to drain before asking the web stream for more bytes. A paused real client in the bounded transport test stopped reads early and later received every byte. This is not a throughput benchmark or a guarantee that already-started application promises are lazy.
- Cancels the response reader on disconnect. The actual 5.12.10 request signal also aborted on a disconnected GET. Cancellation cannot stop application work that ignores its signal.

Provide explicit HEAD routes if they should not run rendering or data loads. The example leaves routing and validation to Fastify and supports a buffered page for strict no-script policies.

A subtle difference from setting `reply.code()` and `reply.header()` before `reply.send(stream)`: the `onSend` hook can run before Fastify extracts a supplied Response's metadata. In the test, the hook saw status 200 and no custom header while the client correctly received 201 and the header. If a hook needs those values, inspect the Response payload or set the reply metadata explicitly before sending a stream.

Fastify does not compress these routes automatically. If you enable compression or put a proxy in front, measure decoded shell arrival separately; see the [actual compression/proxy checks](../express-http/proxy.md).

## Request context

Use explicit props or captured request values for each independent response. Do not rely on an ambient tenant, locale or request ID to be present after the handler returns.

On Node 24, an error recovery that is queued until the next stream read can run in the reader's AsyncLocalStorage scope, not the original handler's scope. Binding the callback alone still lets a returned bare lazy thenable start outside the bound scope. Bind an async callback and await that lazy operation inside it, or pass the values explicitly.

```sh
npm run build
npm run verify:context
```

The probe intentionally uses two fictional tenant contexts and a transport that reads under the other context. It shows the wrong synthetic label for the two unsafe controls, and the correct request label for explicit values and bound-and-awaited recovery. Eager async components, buffered recovery, cancellation and concurrent native Fastify responses are checked separately. It does not imply that Fastify always changes the scope, that a nonce enforces tenant isolation, or that every application has the same lifecycle.

See [Node's AsyncLocalStorage documentation](https://nodejs.org/api/async_context.html#static-method-asynclocalstoragebindfn).

References: [Fastify 5.12 reply](https://fastify.dev/docs/v5.12.x/Reference/Reply/), [request signals and handler timeouts](https://fastify.dev/docs/v5.12.x/Reference/Server/), [Fastify 5.12.10 release](https://github.com/fastify/fastify/releases/tag/v5.12.10).
