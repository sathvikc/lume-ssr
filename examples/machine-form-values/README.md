# Native date/time and number values

Render machine values in form controls, not localized display strings. A plain native form can request a local appointment and a decimal quantity without a client runtime:

```tsx
<input name="slot" type="datetime-local"
  min="2027-01-11T09:00" max="2027-01-11T11:00"
  step={1800} value="2027-01-11T09:30" required />
<input name="quantity" type="number"
  min="0.25" max="5" step="0.25" value="1.50" required />
```

The browser, not Lume SSR, owns the input's editing, normalization and validity. A local date/time has **no timezone offset**; a number input's machine format uses a decimal point. Display the same quantity with Intl.NumberFormat if appropriate (for example, German display `1,50`), but do not put that display string in the number input's value. The native controls are not a locale conversion API provided by the renderer.

Establish the facility's timezone, resolve the requested local time (including any ambiguous or nonexistent DST times) and check availability on the server. The timezone is an app decision, never inferred from a datetime-local value or the browser's location. This small fixture intentionally validates a finite list of advertised local slots and exact decimal quarter units from 0.25 through 5. It accepts ASCII digits with an optional dot followed by digits (leading and trailing zeros are allowed, for example 0.2500, 01.5000 and 5.000); it rejects signs, exponent notation, commas and nonzero fractional precision outside those quarters. It compares the decimal digits directly within the existing body limit, rather than rounding through Number. It is not a validator for every valid HTML number spelling or a general scheduling service. It does not resolve a real instant or make a booking.

## Try it

From the repository root, create an isolated ESM consumer of the exact installed archive:

```sh
checkout="$PWD"
demo="$(mktemp -d)"
tarball="$demo/$(npm pack --ignore-scripts --pack-destination "$demo" --silent)"
cd "$demo"
npm init -y
npm pkg set type=module
npm install "$tarball"
cp "$checkout"/examples/machine-form-values/{view.tsx,server.mjs} .
npx --yes --package typescript@5.9.3 tsc --strict --target ES2022 \
  --module NodeNext --moduleResolution NodeNext --jsx react-jsx \
  --jsxImportSource lume-ssr view.tsx
node server.mjs
```

Open the printed loopback URL. The initial slot is intentionally unavailable on the server. Submit it, see the preserved values and explanation, choose 10:00, then submit again. Try the native reference at /native, resolved at /resolved and ordered at /ordered. The latter renders one complete form fragment; it is not faster or needed for a small page. The /invalid and /hostile variants intentionally render malformed machine values and quote-containing data as negative controls.

[Typed view](view.tsx) · [App-owned validation and native HTML oracle](server.mjs) · [Real browser verifier](verify.mjs)

Client constraint validation does not replace server validation. The server checks the media type and field cardinality, validates the finite slots and quantities again, returns 422 with an explanation for a syntactically valid but unavailable request, and re-renders submitted values. When a forged value is not representable by a native control, the browser can show an empty control; display the rejected text separately with ordinary escaping if users need to understand the failure. The note uses normal textarea children; real POST applies CRLF on wire, and this app normalizes back to LF. The fixture has a small raw-body limit and no external resources or writes; add real authentication, authorization, CSRF, robust body parsing/limits, timezone and availability logic for production.

## Observed on the native platform

Actual installed0.9.3; Node18.20.8 and24.24.0, sandboxed Chrome for Testing156.0.8078.4 and Playwright1.64.1. Both hosts produce the same [browser/HTTP receipt](evidence-node24.json) apart from [host version](evidence-node18.json). Eight real JS-off contexts per host (native, sync, resolved, ordered × en-US/Los Angeles and de-DE/Kolkata), each with clean round-trip and separate malformed/hostile navigations. No client script, CSP script-src none.

- Valid attribute `2027-01-11 09:30:00` becomes native control value `2027-01-11T09:30`. The valueAsNumber is 1799659800000 in both tested timezone contexts; that numerical local-time representation is **not** a conversion to the facility's actual instant. Quantity value/attribute `1.50` and displayed German `1,50` remain distinct. Actual FormData and URL-encoded POST match across all four render paths and both locales/timezones, including the decimal string and CRLF-normalized note.
- Half-hour slot and quarter-unit quantity step mismatches block actual submission, even though FormData construction itself can include an invalid control. The available-looking but server-unavailable initial slot submits, returns422, preserves values, then the corrected request returns200. Two native POSTs per context; invalid attempts produce none.
- Timezone-bearing `2027-01-11T10:00Z` and localized comma quantity `1,50` appear as literal attributes but empty native control values. A separate quote-containing quantity remains a single escaped value attribute and sanitizes empty; no injected focus attribute, event handler, element or script. Markup-looking textarea text safely survives the round-trip.
- Actual direct HTTP controls on every route also reject wrong numeric step, offset-bearing slot and quote-containing quantity with422, duplicate/unknown fields400, and wrong media type415. Bodyless HEAD200, correct method405/Allow, declared oversized body413, and valid receipt200. This does not establish comprehensive input validation or browser/security certification.

Independent review found that the original server-side Number check rounded five forged decimal values onto legal quarters or into range. The corrected example rejects all five on every route and both hosts (40 incorrect accepts become zero). The [frozen checker](decimal-check.mjs) covers 33 exact strings per route: 13 valid and 20 invalid, including lower/upper bounds, leading/trailing zeros, high-precision near-quarters, nondecimal spellings and newline input. In both phases, 264 real POSTs (33 × four routes × two hosts); all 224 unchanged cases retain the exact response digest. [Baseline Node18](decimal-baseline-node18.json), [baseline Node24](decimal-baseline-node24.json), [corrected Node18](decimal-corrected-node18.json), [corrected Node24](decimal-corrected-node24.json). Run `node --unhandled-rejections=strict decimal-check.mjs corrected` in the compiled consumer with the corrected server; use `baseline` with server.mjs from c3ea192a2159d9a0cb4fa6027b3eb219cb7a841a to reproduce the original error. This is an app validation correction only, not an SSR runtime or booking change.

Actual initial bodies native977B, sync979B, resolved983B, ordered982B (known route names and void-tag serialization differ); all four successful direct HTTP receipt bodies456B with identical SHA-2561e4ab927ce43704a8c2d460f80db4b4cbbdcd37de9614c2b4f6c5eb4123f0130. Offline gzip/Brotli and exact hashes are in the receipts; identity HTTP in this fixture, no speed or transfer ranking.

Primary references: [HTML datetime-local](https://html.spec.whatwg.org/multipage/input.html#local-date-and-time-state-(type=datetime-local)), [number state](https://html.spec.whatwg.org/multipage/input.html#number-state-(type=number)), [local dates and times microsyntax](https://html.spec.whatwg.org/multipage/common-microsyntaxes.html#local-dates-and-times), [form entry construction](https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#constructing-the-entry-list).

For replay, install Playwright-core1.64.1 and the Node18.20.8 binary separately, use the [verified official Chrome setup](https://github.com/sathvikc/lume-docs/tree/4f3298e9fe507486d8da382b5fa39c81ab1e68fb/examples/external-docs/rtl-versions) (archive SHA-256 c3e50596aef52c58f8fda3c6b3411c33d34c88b177b3ed1c2243359fd3b8ba20), copy worker.mjs and verify.mjs into the compiled consumer, then:

```sh
node verify.mjs /absolute/tools/node_modules/playwright-core/index.mjs \
  /absolute/chrome-headless-shell /absolute/path/to/node18
node verify.mjs /absolute/tools/node_modules/playwright-core/index.mjs \
  /absolute/chrome-headless-shell "$(command -v node)"
```

The browser automation inspects native FormData and validity through its test harness; no script executes from the page. Existing renderer HTML semantics suffice. No runtime or type API change.

Strict217 core tests pass on each Node host; full packed TypeScript5.4.5/5.9.3 checks and the actual view's [24 typed combinations](typed-evidence.json) pass across classic/automatic/development JSX, NodeNext/Bundler and both hosts. Historical HTTP/2 receipt exact; paused50k ordered report retains5,037,842 bytes/50,002 chunks and SHA-256d7bf048d4a5c347d7d8e8358a0b58b5f5a033efee8111e0b98972c21a851124e, one release. Both site mounts pass pinned Docs0.44.0 checks (17 HTML, 775 local links/assets, 357 fragments, 34 GET/HEAD checks and404 each). Fresh SSR0.9.3 archive78,670B SHA-256b3e374d57a6d5ab6f003e8c80cbc46f2395265bf38976cdd8e8f6f7fa7db7cf4 byte-identical. The example and test tools are source-only.
