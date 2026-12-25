import { Suspense, type Child } from 'lume-ssr';

type Data = { first: string | Promise<string>; second: string | Promise<string> };

function Region({ children }: { children?: Child[] }) {
    return <Suspense fallback={<span data-wait="yes">Waiting</span>}>{children}</Suspense>;
}

// Keep the structural parents in the shell. A temporary div is allowed
// inside a table cell and list item, not directly among rows or items.
export function Dashboard({ first, second }: Data) {
    return <main id="dashboard">
        <table id="stock">
            <caption>Inventory</caption>
            <thead><tr><th scope="col">Item</th><th scope="col">State</th></tr></thead>
            <tbody>
                <tr><th scope="row">Tea</th><td id="cell-a"><Region>{first}</Region></td></tr>
                <tr><th scope="row">Coffee</th><td id="cell-b"><Region>{second}</Region></td></tr>
            </tbody>
        </table>
        <ul id="tasks">
            <li id="item-a"><Region>{first}</Region></li>
            <li id="item-b"><Region>{second}</Region></li>
        </ul>
        <section id="summary"><Region><p>{first}</p></Region></section>
        <section id="graph"><Region>
            <svg width="180" height="60" viewBox="0 0 180 60">
                <text x="5" y="20">{first}</text>
                <rect x="5" y="30" width="20" height="20" />
            </svg>
        </Region></section>
        <section id="equation"><Region>
            <math><mfrac><mn>8</mn><mn>{second}</mn></mfrac></math>
        </Region></section>
        <svg width="300" height="40" viewBox="0 0 300 40">
            <foreignObject width="300" height="40">
                <div id="svg-html"><Region><strong>{first}</strong></Region></div>
            </foreignObject>
        </svg>
        <math><semantics><mtext>Reading</mtext>
            <annotation-xml encoding="text/html">
                <div id="math-html"><Region><strong>{second}</strong></Region></div>
            </annotation-xml>
        </semantics></math>
    </main>;
}
