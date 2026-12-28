import { h, renderDocument } from 'lume-ssr';

export function DisclosurePage({ collision = false }: { collision?: boolean } = {}) {
    // Names are document-wide within the same tree, not scoped to a section.
    const deliveryName = 'delivery-help';
    const accountName = collision ? deliveryName : 'account-help';
    return <main>
        <h1>Choose what to read</h1>
        <section aria-labelledby="compare-heading">
            <h2 id="compare-heading">Compare plans</h2>
            <details id="compare-a">
                <summary id="compare-a-summary">Basic plan</summary>
                <p>5 projects, email support.</p>
                <a href="/plans/basic" id="compare-a-link">Basic plan details</a>
            </details>
            <details id="compare-b" open={false}>
                <summary id="compare-b-summary">Team plan</summary>
                <p>20 projects, team permissions.</p>
                <a href="/plans/team" id="compare-b-link">Team plan details</a>
            </details>
        </section>
        <section aria-labelledby="delivery-heading">
            <h2 id="delivery-heading">Delivery help</h2>
            <details id="delivery-a" name={deliveryName} open>
                <summary id="delivery-a-summary">Pickup</summary>
                <p>Collect at the local counter.</p>
                <a href="/help/pickup" id="delivery-a-link">Pickup hours</a>
            </details>
            <details id="delivery-b" name={deliveryName}>
                <summary id="delivery-b-summary">Shipping</summary>
                <p>Delivery takes three to five days.</p>
                <a href="/help/shipping" id="delivery-b-link">Shipping help</a>
            </details>
        </section>
        <section aria-labelledby="account-heading">
            <h2 id="account-heading">Account help</h2>
            <details id="account-a" name={accountName} open>
                <summary id="account-a-summary">Contact</summary>
                <p>Update your account email.</p>
            </details>
            <details id="account-b" name={accountName}>
                <summary id="account-b-summary">Privacy</summary>
                <p>Manage your contact preferences.</p>
            </details>
        </section>
    </main>;
}

export const css = `
html { font: 16px/1.55 system-ui; color: #193041; background: #f5f7f8; }
body { max-width: 660px; margin: 24px auto; padding: 0 16px; }
h1 { font-size: 1.75rem; margin: 0 0 16px; }
h2 { font-size: 1.1rem; margin: 0 0 12px; }
section { background: white; border: 1px solid #ccd7dc; border-radius: 10px; padding: 14px; margin-bottom: 16px; }
details + details { border-top: 1px solid #d8e1e4; }
summary { cursor: pointer; font-weight: 600; padding: 10px 0; }
summary:focus-visible, a:focus-visible { outline: 3px solid #19619d; outline-offset: 3px; }
details p, details a { margin: 5px 0 12px; padding-left: 18px; }
a { display: inline-block; color: #174e81; }
`;
export function staticPage(collision = false) {
    return renderDocument({
        head: [h('title', null, 'Native disclosures'), h('style', null, css)],
        body: <DisclosurePage collision={collision} />
    });
}
