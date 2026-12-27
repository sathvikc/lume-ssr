import { h, Fragment } from 'lume-ssr';

export type StockRow = { id: number; name: string; available: number };
export const rows: StockRow[] = Array.from({ length: 240 }, (_, i) => ({
    id: i + 1, name: i === 0 ? 'Tea & <coffee> 🍵' : 'Supply ' + (i + 1), available: i + 3
}));
export const note = 'Order <extra> parts & tea.';
export const open = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Stock report</title></head><body><main>';
export const table = '<table><caption>Stock on hand</caption><thead><tr><th scope="col">ID</th><th scope="col">Supply</th><th scope="col">Available</th></tr></thead><tbody>';
export const close = '</tbody></table><p id="report-complete">Report complete.</p></main></body></html>';

export function Header({ url }: { url: string }) {
    return <><h1>Stock report</h1><p>Rows arrive in order. Wait for the report completion note.</p>
        <aside><h2>Supplier note (optional)</h2><p><a href={url}>Open supplier note separately</a></p>
            <iframe title="Supplier note" src={url} sandbox="" width={280} height={132} referrerpolicy="no-referrer" loading="eager" />
        </aside></>;
}
export function Row(row: StockRow) {
    return <tr data-row={row.id}><th scope="row">{row.id}</th><td>{row.name}</td><td>{row.available}</td></tr>;
}
export function Summary({ failed = false }: { failed?: boolean } = {}) {
    return <main><h1>Supplier note</h1><p id="note">{failed ? 'Note unavailable. Try again separately.' : note}</p></main>;
}
