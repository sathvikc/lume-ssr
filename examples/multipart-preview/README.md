# Preview a small text file with a native form

A normal HTML form can submit a file and other fields without JavaScript. Lume SSR renders the page and validation result; the application reads the request and decides what to accept.

```tsx
<form method="post" action="/preview" enctype="multipart/form-data">
    <label for="attachment">Text file</label>
    <input id="attachment" type="file" name="attachment" accept=".txt,text/plain" required />
    <button type="submit" name="intent" value="preview">Preview</button>
</form>
```

This loopback example accepts only a tiny synthetic text file for display. It stores nothing, writes no upload paths and performs no external requests. Do not select personal files.

## Read and validate before rendering

1. Accept the intended method and media type. Check that multipart has a valid boundary, and reject encoded request bodies in this example.
2. Reject a known oversized Content-Length early, then count the actual incoming bytes as you read. Stop above 8 KiB including multipart overhead, even for chunked requests. Only then call the native Fetch body's formData method.
3. Require one attachment, note and submit action; allow the two known repeated labels. Check the File size (1 KiB maximum), declared type and filename length. Decode valid UTF-8 and reject NUL bytes. These checks are not file-type detection or malware scanning.
4. Render the filename, note and decoded content as ordinary JSX text. Never use the filename as a path, or execute or render submitted contents as trusted markup. All responses use no-store.

```js
// bytes are already read and bounded by the application.
const fields = await new Request(url, {
    method: 'POST', headers: { 'content-type': contentType }, body: bytes
}).formData();
const attachment = fields.get('attachment'); // validate cardinality and File type first
```

Use a real, maintained multipart parser or an appropriate upload service for large files. Native formData parses a complete body and can allocate copies; a raw-body cap is not a process-memory limit. The example supports a single valid boundary parameter and relies on the runtime parser for multipart parts, not a complete application MIME parser. It does not implement authentication, authorization, CSRF protection, storage, concurrency quotas or scanning. Real writes need those safeguards.

## Native or enhanced

Open `/` for a native script-free form. On a 422 response the validated note and labels are restored, but the browser cannot repopulate the file field.

Open `/enhanced` for the same form with a small optional external module. It sends FormData with the actual submit button and lets the browser generate the Content-Type boundary. The same server responds with the same HTML and status. Only the result region is replaced, preserving the file selection and draft if validation fails. If JavaScript is unavailable, the ordinary form still submits. No client framework or Lume.js is required.

## Run it

From the repository, Node24 and npm:

```sh
checkout="$PWD"
demo="$(mktemp -d)"
tarball="$demo/$(npm pack --ignore-scripts --pack-destination "$demo" --silent)"
cp "$checkout"/examples/multipart-preview/{view.tsx,tsconfig.json,server.mjs,enhance.js,verify.mjs} "$demo/"
cd "$demo"
npm init -y
npm pkg set type=module
npm install "$tarball"
npm install --save-dev typescript@5.9.3 playwright@1.64.1
npx tsc -p tsconfig.json
node server.mjs
```

Open the printed local URL. Stop the server when done. The browser verifier creates its own in-memory synthetic File payloads, without using a file from the computer.

```sh
node --unhandled-rejections=strict verify.mjs /absolute/path/chrome-headless-shell
```

Actual installed 0.5.1, Node24.24.0, TS5.9.3, Playwright1.64.1 and sandboxed Chrome156.0.8078.4. [Evidence](evidence.json) repeated exactly: the no-JavaScript native submission and optional fetch submission returned identical 1,497-byte success and 1,162-byte validation pages. Escaped file contents, note, filename, labels and submitter match. 27 named wire cases include malformed multipart, wrong media type, invalid UTF-8, repeated fields, file-size failures, 413 for declared and chunked overflow, and 408 for a partial body held beyond the local timeout. Exactly 8,192 bytes reached the parser; both overflow cases did not. A deliberately disconnected partial request did not start parsing; the reader and tracked held-byte counters returned to zero, and the next request succeeded. The cap counts raw entity bytes retained by this small fixture; it does not include parser allocations, socket buffers or concurrent request memory.

[Server](server.mjs) · [Typed view](view.tsx) · [Optional enhancement](enhance.js) · [Verified official Chrome setup](https://github.com/sathvikc/lume-docs/tree/4f3298e9fe507486d8da382b5fa39c81ab1e68fb/examples/external-docs/rtl-versions).

References: [HTML form entry construction](https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#constructing-the-entry-list), [Fetch Body.formData](https://fetch.spec.whatwg.org/#dom-body-formdata), [RFC 7578 multipart/form-data](https://www.rfc-editor.org/rfc/rfc7578.html), [RFC 2046 multipart boundaries](https://www.rfc-editor.org/rfc/rfc2046.html#section-5.1.1), [Node IncomingMessage](https://nodejs.org/download/release/latest-v24.x/docs/api/http.html#class-httpincomingmessage).
