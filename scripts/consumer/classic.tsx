/** @jsx h */
/** @jsxFrag Fragment */
import { h, Fragment } from 'lume-ssr/jsx';
import { renderToString } from 'lume-ssr/render';
import type { Component } from 'lume-ssr';

const Label = ({ name }: { name: string }) => <p>{name}</p>;
const view = <><Label name="A & B" /><span>{'<Seasonal>'}</span></>;
const html = await renderToString(view);
if (html !== '<p>A &amp; B</p><span>&lt;Seasonal&gt;</span>') {
    throw new Error('Invalid classic JSX output');
}
// @ts-expect-error Classic JSX also checks component props.
if (false) { const wrong = <Label name={42} />; }

const Card: Component = ({ children = [] }) => <main>{children.map(c => <p>{c}</p>)}</main>;
const data = { children: '<spread>' };
const cards = <><Card><span {...data} /></Card><Card {...data} /><Card>plain</Card></>;
if (await renderToString(cards) !==
    '<main><p><span>&lt;spread&gt;</span></p></main><main><p>&lt;spread&gt;</p></main><main><p>plain</p></main>') {
    throw new Error('Invalid classic children');
}

// Classic h receives the key prop, unlike automatic JSX.
const RequiredKey = ({ key }: { key: string }) => <b>{key.toUpperCase()}</b>;
const keyProps = { key: 'spread' };
if (await renderToString(<RequiredKey key="classic" />) !== '<b>CLASSIC</b>' ||
    await renderToString(<RequiredKey {...keyProps} key="after" />) !== '<b>AFTER</b>') {
    throw Error('Classic key prop contract');
}

const IndexedClassic = ({ id, key }: { id: string; key: string; [name: string]: unknown }) => <b>{id}{key}</b>;
if (await renderToString(<IndexedClassic id="classic" key="key" />) !== '<b>classickey</b>' ||
    await renderToString(h(IndexedClassic, { id: 'direct', key: 'key' })) !== '<b>directkey</b>') {
    throw Error('Classic indexed key contract');
}
function invalidIndexedClassic() {
    // @ts-expect-error Required named indexed prop remains required.
    h(IndexedClassic, { key: 'key' });
    // @ts-expect-error Required named indexed prop keeps its type.
    h(IndexedClassic, { id: 42, key: 'key' });
}
void invalidIndexedClassic;

const versionedCard = <inventory-card_v2 data-note={'<&"'}>{Promise.resolve('<stock>')}</inventory-card_v2>;
if (await renderToString(versionedCard) !== '<inventory-card_v2 data-note="&lt;&amp;&quot;">&lt;stock&gt;</inventory-card_v2>' ||
    await renderToString(h('inventory-card.v2', null, '<stock>')) !== '<inventory-card.v2>&lt;stock&gt;</inventory-card.v2>') {
    throw Error('ASCII custom element name punctuation');
}
