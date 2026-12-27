# Native forms in typed JSX

Lume SSR renders ordinary HTML controls. Let the browser submit them, validate on the server, then render the form again with the submitted values. No browser JavaScript or form library is needed.

For initial values, use HTML attributes and textarea text, not React's controlled-component props:

```tsx
<input name="name" value={name} required />
<textarea name="note">{note}</textarea>
<select name="topic" multiple>
    {topics.map(topic =>
        <option value={topic} selected={chosen.includes(topic)}>{topic}</option>)}
</select>
<input type="checkbox" name="notify" checked={notify} />
```

On a POST request, read the repeated values with `getAll()`, not only `get()`:

```ts
const fields = await request.formData();
const chosen = fields.getAll('topic');
```

Use the same pattern with `new URL(request.url).searchParams` for GET. Validate single-value cardinality, allowed choices and lengths before using them. On a validation failure, return 422 with the permitted choices and escaped input, and link the error summary to its field.

## Run the example

The workshop preference preview accepts native GET and POST submissions. Choose remote delivery with a short note to see the 422 page; then correct the note. Neither button saves anything.

From the repository root (Node 24 used in verification):

```sh
tarball="$(pwd)/$(npm pack --ignore-scripts --silent)"
cd examples/native-forms
npm ci --ignore-scripts
npm install --no-save --offline --ignore-scripts "$tarball"
npm run build
npm start
```

Open http://127.0.0.1:8000/buffered or http://127.0.0.1:8000/streamed. The second route uses `htmlResponse` with `progressive: false`; both are script-free.

| Control | What the browser sends |
| --- | --- |
| Radio group | Selected value |
| Checkboxes with the same name | One entry per checked box |
| Multiple select | One entry per selected enabled option |
| Checkbox without a value | `on` when checked; nothing when unchecked |
| Textarea | Initial text from children; line endings normalize on submission |
| Disabled and readonly | Disabled omitted; readonly included |
| Submit button | Only the actual submitter's name/value |
| External input with `form="preferences"` | Included with that form |

A disabled fieldset also disables its controls except descendants of its first legend. Set button types explicitly in normal applications; the preview deliberately exercises HTML's default submit behavior and the `formmethod` override.

[View the typed JSX](view.tsx) · [Server and validation](server.ts) · [Browser test](verify.mjs)

## Verified

Actual installed Lume SSR 0.4.0, Node 24.24.0, TypeScript 5.9.3, Playwright 1.64.1 and sandboxed Chrome for Testing 156.0.8078.4. The browser had page JavaScript disabled and responses specified `script-src 'none'`. The test made real native GET and POST navigations on both routes, rather than simulating submission in JavaScript. It also checked the browser's `FormData` with and without a submitter.

The 422 page preserved names, choices and the provided note; correcting it returned 200. A leading note newline survived HTML parsing; both methods submitted CRLF, and the server normalized it back to LF for editing. Literal entity-looking values and tag-like text in the input and textarea remained text, not markup. Initial, GET, invalid POST and corrected POST response bytes matched both render paths except the form action; neither contains swap scripts. Invalid duplicate single values and unknown choices returned 400; wrong content type returned 415. Repeat verification reproduced the [same evidence](evidence.json).

```sh
npm run verify -- /absolute/path/chrome-headless-shell
```

Use the [verified official Chrome setup](https://github.com/sathvikc/lume-docs/tree/4f3298e9fe507486d8da382b5fa39c81ab1e68fb/examples/external-docs/rtl-versions). No sandbox bypass is needed. This is an isolated local preview with fictional inputs, not a production form backend or a browser/accessibility certification. Do not put sensitive input in GET URLs. Add appropriate authentication, authorization, CSRF protection, request limits and validation for real writes. Keep interactive controls outside pending swap boundaries when editing state must survive; see the [streaming form example](../express-http/README.md#keep-editable-controls-outside-a-pending-swap).

HTML references: [form entry construction](https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#constructing-the-entry-list), [form elements](https://html.spec.whatwg.org/multipage/form-elements.html), [FormData](https://developer.mozilla.org/en-US/docs/Web/API/FormData/FormData).

For a native confirmation modal with validation, dismissal without POST and an ordinary-page fallback, see the [dialog review recipe](../dialog-review/README.md).

For a form with English and Arabic content, see the [native locale example](../native-locale/README.md). It shows independent field direction, native direction submission and localized number/date display without a translation framework or client script.
