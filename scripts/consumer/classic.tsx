/** @jsx h */
/** @jsxFrag Fragment */
import { h, Fragment } from 'lume-ssr/jsx';
import { renderToString } from 'lume-ssr/render';

const Label = ({ name }: { name: string }) => <p>{name}</p>;
const view = <><Label name="A & B" /><span>{'<Seasonal>'}</span></>;
const html = await renderToString(view);
if (html !== '<p>A &amp; B</p><span>&lt;Seasonal&gt;</span>') {
    throw new Error('Invalid classic JSX output');
}
// @ts-expect-error Classic JSX also checks component props.
if (false) { const wrong = <Label name={42} />; }
