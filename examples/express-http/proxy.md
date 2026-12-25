# Stream through a reverse proxy

Start with the normal proxy configuration. Test whether the client receives the **decoded HTML shell**, not just response headers or compressed bytes. If the origin already sends the shell early, adding another flush setting may not help.

For the local Express demo in this directory, a simple Caddy configuration is:

```caddyfile
{
    admin off
    auto_https off
    persist_config off
}
http://127.0.0.1:8080 {
    bind 127.0.0.1
    reverse_proxy 127.0.0.1:8000
}
```

Start Express with `npm start` or `npm start -- flush` for origin gzip with explicit flushing. This configuration is for local HTTP only.

## What the actual proxy did

After the [example setup](README.md), run the fixture with a local [Caddy 2.11.9](https://github.com/caddyserver/caddy/releases/tag/v2.11.9) executable:

```sh
npm run verify:proxy -- /path/to/caddy
```

It starts three Express origins and a separate real Caddy process on ephemeral loopback ports, validates and inspects Caddy's adapted JSON, then stops them. The fixture holds the data promise open, observes actual origin writes, decodes partial origin bytes and incrementally decodes downstream bytes, and only then releases the data.

| Proxy route | Origin encoding | Origin decoded shell | Client decoded shell |
| --- | --- | --- | --- |
| Direct (no proxy) | Identity | Yes | Yes |
| Default Caddy | Identity | Yes | Yes |
| `response_buffers 1MiB` | Identity | Yes | No |
| `flush_interval -1` | Identity | Yes | Yes |
| `flush_interval -1` | Default gzip | No | No |
| `flush_interval -1` | Explicitly flushed gzip | Yes | Yes |
| `response_buffers 1MiB` | Explicitly flushed gzip | Yes | No |

In three complete runs, all seven final decoded documents were 896 bytes and matched except for the fresh CSP nonce. The gzip-default route delivered headers and coded bytes but no decoded shell during the 200 ms held-data observation. Both response-buffered controls withheld even headers. The default proxy already flushed this unknown-length origin response; explicit low-latency mode could not undo an upstream codec's buffering. Do not enable large response buffers for these routes just to copy the control configuration.

## Ask intermediaries for incremental delivery

For a route that truly needs incremental forwarding, the optional [RFC 10036](https://www.rfc-editor.org/rfc/rfc10036.html) response header requests it:

```js
return htmlResponse(Page, { headers: { Incremental: '?1' } });
```

Lume SSR supports ordinary response headers; it does **not** add this one by default. With the actual Caddy version in the fixture:

- Default proxy forwarded the header and decoded shell before data finished.
- A proxy configured with `response_buffers 1MiB` returned 501, not a silently buffered successful page. No partial shell reached the client; cooperative origin work canceled.
- With `proxy_status_name lume-fixture`, that refusal also returned `Proxy-Status: lume-fixture;error=incremental_refused`. Without a configured name it did not return the header.

An intermediary may not support this field, or may refuse incremental forwarding. Do not set it on every response as a performance trick.

## Check the entire response lifecycle

In the actual HTTP/1.1 fixture, the default and explicit low-latency routes both preserved a clean pre-shell 500, safe late recovery, fatal already-200 body failure, valid CSP nonces and bodyless HEAD. Direct, default and low-latency routes all propagated a real client disconnect to the origin's cooperative abort signal. A 256 KiB gzip replacement also arrived intact through Caddy.

The [Caddy documentation](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy) describes negative flush intervals as leaving backend requests running after client disconnect; this pinned local HTTP transport instead propagated cancellation in all three runs. The [v2.11.9 source](https://github.com/caddyserver/caddy/blob/v2.11.9/modules/caddyhttp/reverseproxy/reverseproxy.go#L1107-L1116) derives the round-trip context from the cloned request, and its [flush logic](https://github.com/caddyserver/caddy/blob/v2.11.9/modules/caddyhttp/reverseproxy/streaming.go#L281-L309) already flushes unknown-length responses immediately. Test the exact proxy/transport you deploy, rather than deriving a cancellation guarantee from a flush flag. Keep application-owned deadlines and cancellation.

Checked with Node 24.24.0, Express 5.3.0, compression 1.8.2, installed local Lume SSR 0.3.8 and the official Linux amd64 Caddy 2.11.9 release archive (SHA-256 `5b8cb7faf8726a2028ad96a66e54e6e81e8f361bc6175e5d22bbd997cc5177fb`, matching release metadata). No proxy binary is vendored or installed by the library. These are controlled local HTTP/1.1 observations, not production latency, browser paint, HTTP/2/3, TLS, CDN or universal cancellation guarantees.
