import { renderDocument } from 'lume-ssr';

export type Receipt = { name: string; bytes: number; mime: string; text: string; note: string; tags: string[]; intent: string };
export type Draft = { note: string; tags: string[] };
type Props = { enhanced?: boolean; receipt?: Receipt; error?: string; status?: number; draft?: Draft };

export function Page({ enhanced = false, receipt, error, status, draft }: Props) {
    return renderDocument({
        head: <><title>Text file preview</title><meta name="referrer" content="no-referrer" /></>,
        body: <main>
            <h1>Text file preview</h1>
            <p>This preview accepts synthetic text files only. It does not save files.</p>
            <form id="preview" action="/preview" method="post" enctype="multipart/form-data">
                <label for="attachment">Text file (up to 1 KiB)</label>
                <input id="attachment" type="file" name="attachment" accept="text/plain,.txt" required />
                <label for="note">Note</label>
                <textarea id="note" name="note" maxlength="120">{draft?.note}</textarea>
                <fieldset><legend>Labels</legend>
                    <label><input type="checkbox" name="tag" value="review" checked={draft?.tags.includes('review')} /> Review</label>
                    <label><input type="checkbox" name="tag" value="sample" checked={draft?.tags.includes('sample')} /> Sample</label>
                </fieldset>
                <button type="submit" name="intent" value="preview">Preview</button>
            </form>
            <section id="result" aria-live="polite" data-status={status ?? 200}>
                {error ? <><h2>Could not preview</h2><p>{error}</p></> : receipt ?
                    <><h2>Preview received</h2>
                        <dl>
                            <dt>Filename</dt><dd id="filename">{receipt.name}</dd>
                            <dt>Size</dt><dd id="size">{receipt.bytes}</dd>
                            <dt>Declared media type</dt><dd id="mime">{receipt.mime}</dd>
                            <dt>Note</dt><dd id="submitted-note">{receipt.note}</dd>
                            <dt>Labels</dt><dd id="tags">{receipt.tags.join(', ')}</dd>
                            <dt>Intent</dt><dd id="intent">{receipt.intent}</dd>
                        </dl>
                        <pre id="text">{receipt.text}</pre>
                    </> : <p>No file previewed yet.</p>}
            </section>
            {enhanced && <script type="module" src="/enhance.js" />}
        </main>
    });
}
