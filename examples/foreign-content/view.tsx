import { htmlResponse, renderDocument } from 'lume-ssr';

type Reading = { label: string; count: number };
const readings: readonly Reading[] = [
    { label: 'Open & ready', count: 8 },
    { label: 'Closed <review>', count: 5 }
];

function StatusIcon() {
    return <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden={true}>
        <path d="M2 8 L6 12 L14 4" fill="none" stroke="currentColor" stroke-width={2} />
    </svg>;
}

function Chart({ title, rows }: { title: string; rows: readonly Reading[] }) {
    return <figure>
        <svg role="img" aria-labelledby="chart-title chart-description"
            width={220} height={100} viewBox="0 0 220 100">
            <title id="chart-title">{title}</title>
            <desc id="chart-description">Counts are listed in the table below.</desc>
            <defs>
                <linearGradient id="bar-fill" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stop-color="#334155" />
                    <stop offset="100%" stop-color="#475569" />
                </linearGradient>
            </defs>
            {rows.map((row, i) => <g key={i}>
                <rect x={0} y={i * 32} width={row.count * 18} height={22}
                    fill="url(#bar-fill)" />
                <text x={row.count * 18 + 5} y={i * 32 + 17}>{row.count}</text>
            </g>)}
            <foreignObject x={0} y={72} width={220} height={28}>
                <div style={{ fontSize: '12px' }}>Count per status</div>
            </foreignObject>
        </svg>
        <figcaption>{title}</figcaption>
        <table>
            <caption>Counts by status</caption>
            <thead><tr><th scope="col">Status</th><th scope="col">Count</th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.label}>
                <th scope="row">{row.label}</th><td>{row.count}</td>
            </tr>)}</tbody>
        </table>
    </figure>;
}

function Formula() {
    return <section>
        <h2>Open share</h2>
        <p>Eight of thirteen readings are open.</p>
        <math display="block" aria-label="Eight divided by thirteen">
            <mfrac displaystyle="false"><mn>8</mn><mn>13</mn></mfrac>
        </math>
    </section>;
}

export const title = 'Status & review <sample> "today"';

export async function page(): Promise<string> {
    return renderDocument({
        head: <title>Daily report</title>,
        body: <main>
            <h1><StatusIcon /> Daily report</h1>
            <Chart title={title} rows={readings} />
            <Formula />
        </main>
    });
}

export function response(): Response {
    return htmlResponse(page, {
        progressive: false,
        headers: { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'none'" }
    });
}
