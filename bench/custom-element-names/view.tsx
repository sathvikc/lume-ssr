import { h, renderToString } from 'lume-ssr';
const versionedCard = <inventory-card_v2 data-note={'<&"'}>{Promise.resolve('<stock>')}</inventory-card_v2>;
const dottedCard = h('inventory-card.v2', null, '<stock>');
if (await renderToString(versionedCard) !== '<inventory-card_v2 data-note="&lt;&amp;&quot;">&lt;stock&gt;</inventory-card_v2>' ||
    await renderToString(dottedCard) !== '<inventory-card.v2>&lt;stock&gt;</inventory-card.v2>') {
    throw Error('ASCII custom element name punctuation');
}
