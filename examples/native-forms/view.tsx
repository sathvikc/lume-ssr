import { renderDocument } from 'lume-ssr';

export const tags = ['manual', 'support', 'training'];
export const topics = ['&copy;', '<fast>', 'accessibility'];
export const locales = ['en', 'es'];
export type Values = { name: string; note: string; delivery: string; tags: string[]; topics: string[]; locale: string; notify: boolean };
export const defaults: Values = {
    name: 'Workshop', note: '\nBring & review <notes>', delivery: 'pickup',
    tags: ['manual', 'support'], topics: ['&copy;', '<fast>'], locale: 'es', notify: true
};
export type PageProps = { action: '/buffered' | '/streamed'; values: Values; error?: string; received?: [string, string][] };

export function Page({ action, values, error, received }: PageProps) {
    return renderDocument({
        head: <title>{error ? 'Check your preferences' : 'Workshop preferences'}</title>,
        body: <main>
            <h1>{error ? 'Check your preferences' : 'Workshop preferences'}</h1>
            <p>This local preview does not save or send your preferences.</p>
            {error && <p id="summary">Check <a href="#note">the delivery note</a>: {error}</p>}
            <form id="preferences" action={action} method="post">
                <p><label htmlFor="name">Name</label> <input id="name" name="name" required value={values.name} disabled={false} /></p>
                <fieldset>
                    <legend>Delivery</legend>
                    {['pickup', 'remote'].map(value =>
                        <label><input type="radio" name="delivery" value={value} checked={values.delivery === value} required /> {value} </label>)}
                </fieldset>
                <fieldset>
                    <legend>Include</legend>
                    {tags.map(value =>
                        <label><input type="checkbox" name="tag" value={value} checked={values.tags.includes(value)} /> {value} </label>)}
                </fieldset>
                <p><label htmlFor="topics">Topics (choose more than one)</label> <select id="topics" name="topic" multiple size={3}>
                    {topics.map(value => <option value={value} selected={values.topics.includes(value)}>{value}</option>)}
                    <option value="retired" disabled>Retired topic</option>
                </select></p>
                <p><label htmlFor="locale">Language</label> <select id="locale" name="locale">
                    {locales.map(value => <option value={value} selected={values.locale === value}>{value}</option>)}
                </select></p>
                <p><label><input type="checkbox" name="notify" checked={values.notify} /> Notify me</label></p>
                <p><label htmlFor="note">Delivery note</label> <textarea id="note" name="note" rows={4}
                    aria-invalid={error ? true : undefined} aria-describedby={error ? 'note-error' : undefined}>{values.note}</textarea></p>
                {error && <p id="note-error">{error}</p>}
                <p><label>Workshop <input name="workshop" readonly value="W-1" /></label></p>
                <fieldset disabled>
                    <legend><label>Reference <input name="reference" value="R-1" readonly /></label></legend>
                    <label>Unavailable <input name="unavailable" value="ignore" /></label>
                </fieldset>
                <p><label>Disabled <input name="disabled" disabled value="ignore" /></label></p>
                <button type="button" name="ignore" value="ignore">Not a submit button</button>{' '}
                <button name="intent" value="preview" formmethod="get">Preview by GET</button>{' '}
                <button type="submit" name="intent" value="check">Check by POST</button>
            </form>
            <input form="preferences" type="hidden" name="source" value="workshop" />
            {received && <section aria-labelledby="receipt-heading">
                <h2 id="receipt-heading">Received fields</h2>
                <dl>{received.map(([key, value]) => <><dt>{key}</dt><dd>{value}</dd></>)}</dl>
            </section>}
        </main>
    });
}
