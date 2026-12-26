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
