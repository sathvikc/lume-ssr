# Native dialog confirmation and form submission

A server-rendered confirmation form can open a real modal, validate required fields, cancel without sending a request, reset its original values and submit a normal POST without any application JavaScript. Use ordinary HTML attributes in typed JSX; Lume SSR needs no new API.

![Native confirmation dialog showing quantity 3, Ship delivery, a note and the Reset, Confirm and Cancel buttons](../screenshots/images/dialog-review-open.png)

Actual local Chrome capture with page JavaScript disabled. Enter opens the dialog; confirming sends a normal POST. [See the actual receipt](../screenshots/images/dialog-review-receipt.png). [Run the preview](#run-the-preview).


```tsx
<button type="button" commandfor="review" command="show-modal">Review request</button>
<a href="/review">Open review page instead</a>
<dialog id="review" aria-labelledby="review-title">
    <h2 id="review-title">Review supply request</h2>
    <form method="post" action="/receipt">
        <label for="note">Request note</label>
        <textarea id="note" name="note" required></textarea>
        <button type="reset">Reset fields</button>
        <button type="submit" name="intent" value="confirm">Confirm request</button>
        <button type="submit" formmethod="dialog" formnovalidate value="cancel">Cancel</button>
    </form>
</dialog>
```

The cancel button overrides the form's POST method with the native dialog method. It closes the dialog and sets its returnValue, without an HTTP submission. Give it formnovalidate so an incomplete required field cannot trap the user in the dialog. Dismissal is not reset: reopening normally preserves the edited fields. Explicit reset returns to the server-rendered defaults. Escape follows browser modal dismissal behavior. Only the confirm submitter enters the POST. Use an ordinary labelled form page as a fallback for browsers without declarative invoker commands; a dialog-only cancel button has no enclosing dialog on that page, so use a normal cancel link there instead.

The [typed view](view.tsx) and [small local server](server.mjs) implement this for a fictional workshop request, including editable quantity, delivery choice, checkbox and note. The receipt validates the submitted values and echoes safely escaped text; nothing is saved, reserved or charged. In the progressive route, the modal and form stay outside the pending availability status boundary, so a later swap does not replace the user's edited controls. This is application composition, not a renderer hydration or form-management feature.

## Run the preview

With Node18+ and the checkout root:

```sh
checkout="$PWD"
work="$(mktemp -d)"
tarball="$work/$(npm pack --ignore-scripts --pack-destination "$work" --silent)"
mkdir "$work/demo"
cp "$checkout"/examples/dialog-review/{view.tsx,server.mjs} "$work/demo/"
cd "$work/demo"
npm init -y
npm pkg set type=module
npm install --ignore-scripts "$tarball"
npm install --save-dev --ignore-scripts typescript@5.9.3
npx tsc --strict --target ES2022 --module NodeNext --moduleResolution NodeNext --jsx react-jsx --jsxImportSource lume-ssr view.tsx
node server.mjs
```

Open the printed local /sync URL. /resolved, /ordered and /progressive use the same form. /review is the ordinary form page linked from the modal route. /bad-cancel and /outside-dialog are deliberate negative teaching controls, not production pages. The server is loopback-only; it receives a bounded synthetic preview payload, rejects unsupported content types and duplicate/invalid fields, and performs no writes. In a real app validate all input again, enforce authentication/authorization, anti-CSRF, request/time limits and safe handling of personal data. A modal or browser constraint validation is not a mutation or security boundary.

## Actual evidence

Compare the exact installed SSR0.9.1 package with [independently written native HTML](native.html) and Preact11.3.0/render-to-string6.8.4 using the same authored view transpiled through its automatic JSX runtime (runtime comparison only; Lume's own view is strictly type-checked). Real Chrome156.0.8078.4 under Playwright1.64.1 drove native keyboard interactions and HTTP submissions with JS disabled, CSP script-src none on ordinary routes. Progressive tests ran both with scripts disabled and with only the nonce-authorized renderer swap script; no application script.

| Local document | Raw bytes | Gzip level 6 | Brotli quality 11 |
| --- | ---: | ---: | ---: |
| Native reference | 1,484 | 681 | 473 |
| Preact | 1,481 | 676 | 473 |
| Lume sync, resolved, ordered (byte-identical) | 1,490 | 686 | 475 |

The compressed columns are local compression of the actual body, not HTTP compressed transfer. Small formatting differences do not establish a performance ranking. The progressive body is 2,008 raw bytes including two renderer scripts and a fresh request nonce; no app JS. The progressive test permits inline marker styles but no scripts without the matching nonce. Its shell arrived before the held status, verified by opening and editing the modal while the status was still pending. Only after release did the enhanced route swap in the status. The same input node, focus and edited values survived. The JS-off route kept its fallback but the native form still opened, canceled, reset and submitted. Both nonce scripts matched the response's fresh CSP nonce.

Across seven modal contexts and the ordinary fallback page per host, the browser actually observed:
- The named native modal (CDP accessibility role dialog, name Review supply request and modal true), autofocus on quantity, Tab reaches delivery, keyboard Enter opens/activates native controls, and cancel/Escape restore invoker focus. This is a Chromium accessibility-tree/keyboard observation, not assistive-technology certification.
- Empty required note prevents confirm. Cancel with formmethod=dialog and formnovalidate closes without HTTP, returnValue is cancel, and edited draft remains on reopen; reset restores quantity2, pickup, checked notify and empty note.
- Exactly one browser /receipt request per context, a POST from Confirm. Actual FormData and encoded request include the hidden item, quantity3, ship, hostile-looking multiline note and intent=confirm, excluding the unchecked notify and cancel/reset controls. The browser sends CRLF for the textarea newline; the server receipt renders literal text and no injected image.
- Always-visible fallback link reaches the full-page form without invoking commandfor; its Cancel link navigates back without POST. Negative control without formnovalidate stays modal and focuses invalid note; correcting note lets Cancel close. A formmethod=dialog submitter outside a dialog has no effect in the tested browser. A directly injected duplicate quantity is rejected with 422.

The browser controller uses Node24.24.0 because the pinned Playwright requires Node20+, and uses an optional child process to run the **actual installed SSR server on Node18.20.8**. Both complete receipts are identical except the server version. The [Node24 receipt](evidence-node24.json) and [Node18 receipt](evidence-node18.json) record raw/encoded payloads, keyboard and modal states and explicit negative controls. Command support varies by browser release; test your supported clients and retain the ordinary review route.

## Reproduce the browser and typed checks

In the same disposable demo directory, copy the verification fixtures as well:

```sh
cp "$checkout"/examples/dialog-review/{native.html,verify.mjs,worker.mjs,typed-check.mjs} .
tools="$(mktemp -d)"
npm install --prefix "$tools" --ignore-scripts preact@11.3.0 preact-render-to-string@6.8.4 playwright-core@1.64.1 typescript@5.4.5 typescript59@npm:typescript@5.9.3 node-linux-x64@18.20.8
node typed-check.mjs "$PWD" "$tools"
node verify.mjs "$tools" "$tools/node_modules/playwright-core/index.mjs" /absolute/path/chrome-headless-shell
node verify.mjs "$tools" "$tools/node_modules/playwright-core/index.mjs" /absolute/path/chrome-headless-shell "$tools/node_modules/node-linux-x64/bin/node"
```

Use the official [Chrome for Testing archive](https://googlechromelabs.github.io/chrome-for-testing/) (the pinned Linux x64 headless shell is 156.0.8078.4); use your own compatible Node18 binary instead of the Linux x64 package on other platforms. The optional worker launches the real alternate server under that executable, not a simulated runtime. All twelve TypeScript5.4.5/5.9.3, NodeNext/Bundler and classic/automatic/development JSX configurations render the unchanged view on both Node18 and Node24 with identical body bytes. The [typed receipt](evidence-types.json) retains the 24 checks. The typed body hash is 700ae53c56eb57a58d74c649d3930935b3f116e1c4f867e694f3b2f7a6c9a325 (1,306 bytes before the fixed document wrapper). All210 strict core tests pass on both Node hosts; the existing HTTP/2 receipt reproduces byte-identically, and the [paused 50,000-row report](evidence-paused-report.json) retains its established 5,037,842 bytes, 50,002 chunks, digest and one release. The package is byte-identical to the approved 0.9.1 archive, SHA-256 5b8f448d486f070265cefb1e64838ab0490f2a4551e7be7ddaa4caea56fa0a80. No runtime dependency, declaration, export, site or version change is needed; this is a source-only adoption recipe, not a release or deployment.

References: [WHATWG dialog](https://html.spec.whatwg.org/multipage/interactive-elements.html#the-dialog-element), [button command and submitter](https://html.spec.whatwg.org/multipage/form-elements.html#the-button-element), [form submission and dialog method](https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#form-submission-algorithm), [MDN invoker commands](https://developer.mozilla.org/en-US/docs/Web/API/Invoker_Commands_API).
