# Security Policy

## Trust boundaries

The renderer encodes text for ordinary HTML children and quoted attributes.
Choose the right position for your data.

| Position | Contract |
| --- | --- |
| Element or Fragment children, renderSequence and sequenceResponse yields and callback results, including nested arrays, promises and Suspense error replacements | Plain text is escaped. Rendered elements pass through. |
| Root strings in renderToString, renderToStream and htmlResponse, including results from functions and arrays | Already serialized HTML. Never pass untrusted strings. |
| renderArray callback results and renderDocument head, body and scripts | Trusted markup, including after awaiting. Use elements for dynamic data. |
| Attribute values, style object names and values, document lang and state id | HTML-escaped. Applications must separately validate CSS, URLs and other interpreted values. |
| serializeState JSON | Literal less-than signs and U+2028/U+2029 are escaped. Read with JSON.parse on textContent. |

`raw()`, constructing `SafeString` directly and `dangerouslySetInnerHTML`
explicitly trust markup. Keep those operations local and auditable. Never
mutate a rendered value. `escapeHtml` passes SafeString through and leaves
other non-string inputs unchanged. Attribute serialization stringifies first.

For an untrusted text value at a trusted-markup boundary, wrap it in `Fragment({ children: value })`; nested strings and promises are escaped without adding a DOM element. See the [safe text recipe](docs/api-rendering.md#render-untrusted-text-without-a-wrapper). This is ordinary child encoding, not HTML sanitization.

Control tag and prop selection. Invalid tag names throw and unsafe attribute
names are dropped, including after plugin transforms. **Do not spread arbitrary
input as props.** Valid names can still select handlers, directives, srcdoc,
dangerouslySetInnerHTML or URLs with unsafe schemes. HTML encoding does not
make script or style bodies safe. Plugins are trusted code with the same
access to raw markup APIs as components.

The runtime has no external dependencies and uses no dynamic code.

## Changes we will not accept

These are red lines for maintainers, contributors, and AI agents alike:

- Any global option, environment variable, plugin capability, or "fast mode"
  that **disables or weakens escaping or name validation** — even opt-in.
  Escape hatches must stay per-call-site (`raw()`), never ambient.
- Widening `VALID_ATTR_NAME` / `VALID_TAG_NAME` without demonstrating the added characters cannot break out of an attribute or tag context.
- Adding a runtime dependency to `src/`.
- Security-sensitive changes without a regression test reproducing the
  attack they prevent.
- Documentation or examples that pass user input to `raw()`, `dangerouslySetInnerHTML`, or unsanitized `<script>` interpolation. Docs must model the safe pattern (`serializeState`, escaping by default).
- `eval`/`new Function`, or fetching remote code at render time.

## Known limitations (honest list)

- `raw()` and `dangerouslySetInnerHTML` are trust declarations — Lume-SSR cannot protect you from HTML you explicitly mark as trusted. Sanitize untrusted HTML (e.g. rendered Markdown from users) with a dedicated sanitizer before wrapping it.
- String event-handler attributes (`onclick="..."`) are escaped against attribute breakout, but the *JavaScript inside them* is your responsibility. Never interpolate user input into them; prefer the data-attribute delegation pattern.
- Streamed Suspense content is inserted via `<template>` elements; content containing a literal `</template>` sequence inside raw (trusted) HTML could terminate the chunk early. Escaped content is unaffected.
- Stream swaps use inline script tags outside element plugins. Supply a fresh,
  server-generated CSP nonce per response via the `nonce` option; the renderer
  escapes it in every generated script attribute. The server controls CSP
  headers and validates any policy inputs. Never keep a request nonce in
  global plugin state. Use `progressive: false` under script-src 'none', when
  JavaScript must be optional, or when a temporary div is invalid or outside
  the ordinary live DOM (such as authored inert template contents).
- Reserved stream markers and the swap function are an internal protocol,
  not a security boundary. Do not create matching reserved attributes in
  application markup, mutate boundary markers, reuse an emitted boundary,
  or combine multiple progressive streams in one document. The swap uses
  its immediately preceding template and only a unique matching destination;
  duplicates recognized by the renderer reject the body.

## Reporting a vulnerability

Please **do not open a public issue** for security reports. Email
**sathvikchinnu@gmail.com** with a proof of concept. You should receive a
response within 72 hours. Fixes ship with a regression test and a credit in
the release notes (unless you prefer anonymity).
