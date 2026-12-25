import { renderDocument, Suspense } from 'lume-ssr';

const topics = [
    { value: 'billing', label: 'Billing' },
    { value: 'stock', label: 'Stock & supplies' },
    { value: 'other', label: 'Other' }
];
type Values = { note: string; topics: string[]; notify: boolean };
export const initialValues: Values = { note: '\nFictional <note> & details', topics: ['stock'], notify: true };

// Native HTML initial values, not controlled React form props.
export function RequestPage({ values, status }: { values: Values; status: string | Promise<string> }) {
    return renderDocument({
        head: [<title>Request preview</title>],
        body: [<main>
            <h1>Request preview</h1>
            <p>Fictional data only; nothing is saved.</p>
            <form action="/form/preview" method="post" id="request">
                <label for="note">Note</label>
                <textarea id="note" name="note" rows={4} maxlength={200}>{values.note}</textarea>
                <label for="topics">Topics</label>
                <select id="topics" name="topic" multiple>
                    {topics.map(topic => <option value={topic.value} selected={values.topics.includes(topic.value)}>{topic.label}</option>)}
                </select>
                <label><input type="checkbox" name="notify" value="yes" checked={values.notify}/> Show notification preference</label>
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
