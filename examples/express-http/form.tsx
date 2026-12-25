import { renderDocument, Suspense } from 'lume-ssr';

const topics = [
    { value: 'billing', label: 'Billing' },
    { value: 'stock', label: 'Stock & supplies' },
    { value: 'other', label: 'Other' }
];
type Values = { note: string; topics: string[]; notify: boolean };
export const initialValues: Values = { note: '\nFictional <note> & details', topics: ['stock'], notify: true };

// Static local stylesheet; the renderer still owns no browser styling policy.
export const formStyles = `
:root { font: 100%/1.5 system-ui, sans-serif; color: #182b2a; background: #f6f8f5; }
body { max-width: 42rem; margin: auto; padding: 1rem; }
main { padding-block: .75rem; }
h1 { margin: 0 0 .5rem; line-height: 1.2; }
p { overflow-wrap: anywhere; }
form { display: grid; gap: 1rem; padding: 1rem; border: 1px solid #ced8d2; border-radius: .4rem; background: white; }
.field label { display: block; font-weight: 600; margin-bottom: .25rem; }
.hint { color: #405651; font-size: .875rem; margin: .25rem 0; }
textarea, select, button { font: inherit; box-sizing: border-box; max-width: 100%; }
textarea, select { display: block; width: 100%; padding: .55rem; border: 1px solid #596b68; border-radius: .25rem; background: white; color: inherit; }
textarea { resize: vertical; }
select[multiple] { min-height: 6.5rem; }
.check { display: flex; align-items: flex-start; gap: .5rem; }
.check input { margin-top: .35rem; }
button { justify-self: start; min-height: 44px; padding: .55rem .9rem; border: 0; border-radius: .25rem; background: #075c57; color: white; cursor: pointer; }
section[aria-label="Availability"] { margin-block: 1rem; padding: .7rem 1rem; border-left: .25rem solid #075c57; background: #e5efea; }
section[aria-label="Availability"] p { margin: 0; }
a { color: #075c57; }
a:focus-visible, input:focus-visible, textarea:focus-visible, select:focus-visible, button:focus-visible { outline: .2rem solid #0a645d; outline-offset: .16rem; }
`;


// Native HTML initial values, not controlled React form props.
export function RequestPage({ values, status }: { values: Values; status: string | Promise<string> }) {
    return renderDocument({
        head: [<title>Request preview</title>, <link rel="stylesheet" href="/form.css"/>],
        body: [<main>
            <h1>Request preview</h1>
            <p>Fictional data only; nothing is saved.</p>
            <form action="/form/preview" method="post" id="request">
                <div class="field">
                    <label for="note">Note</label>
                    <textarea id="note" name="note" rows={4} maxlength={200}>{values.note}</textarea>
                </div>
                <div class="field">
                    <label for="topics">Topics</label>
                    <p id="topics-hint" class="hint">Select any that apply.</p>
                    <select id="topics" name="topic" multiple aria-describedby="topics-hint">
                        {topics.map(topic => <option value={topic.value} selected={values.topics.includes(topic.value)}>{topic.label}</option>)}
                    </select>
                </div>
                <label class="check"><input type="checkbox" name="notify" value="yes" checked={values.notify}/> Show notification preference</label>
                <button type="submit">Preview</button>
            </form>
            <section aria-label="Availability">
                <Suspense fallback={<p role="status">Checking availability…</p>} onError={() => <p>Availability unavailable.</p>}>
                    <p role="status">{status}</p>
                </Suspense>
            </section>
            <p><a href="/form?buffered=1">Wait for complete content without scripts</a></p>
        </main>]
    });
}

export function readValues(body: unknown): Values | null {
    if (!body || typeof body !== 'object') return null;
    const { note, topic, notify } = body as Record<string, unknown>;
    const selected = topic === undefined ? [] : Array.isArray(topic) ? topic : [topic];
    if (typeof note !== 'string' || note.length > 200 ||
        selected.length > topics.length || !selected.every(value => topics.some(item => item.value === value)) ||
        new Set(selected).size !== selected.length || (notify !== undefined && notify !== 'yes')) return null;
    return { note, topics: selected as string[], notify: notify === 'yes' };
}
