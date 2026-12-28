const assert = Object.assign((condition: boolean) => { if (!condition) throw Error('assertion failed'); }, { equal(a: unknown, b: unknown) { if (a !== b) throw Error(String(a) + ' !== ' + String(b)); } });
import {
    h, createElement, Fragment, raw, renderToString, SafeString,
    type Child, type Component, type ComponentResult, type Element
} from 'lume-ssr';
import { jsx, jsxs } from 'lume-ssr/jsx-runtime';
import { jsxDEV } from 'lume-ssr/jsx-dev-runtime';

type Props = { text: string };
const Native = (async ({ text }: Props): Promise<SafeString> =>
    raw(await renderToString(h('b', null, text)))) satisfies Component<Props>;

const direct: Promise<SafeString> = h(Native, { text: '<Tea>' });
const created: Promise<SafeString> = createElement(Native, { text: '<Tea>' });
const automatic: Promise<SafeString> = jsx(Native, { text: '<Tea>' });
const staticChildren: Promise<SafeString> = jsxs(Native, { text: '<Tea>' });
const development: Promise<SafeString> = jsxDEV(Native, { text: '<Tea>' });
const nativeResults = await Promise.all([direct, created, automatic, staticChildren, development]
    .map(result => result.catch(() => raw('failure')).finally(() => {})));
assert(nativeResults.every(result => String(result) === '<b>&lt;Tea&gt;</b>'));

function handleTag(result: ReturnType<typeof Fragment>) {
    if (result instanceof SafeString) return Promise.resolve(result);
    return result.catch(() => raw('failure')).finally(() => {});
}
const tag = await handleTag(h('p', null, Promise.resolve('<Tag>')));
assert.equal(String(tag), '<p>&lt;Tag&gt;</p>');

function handleOldComponentResult(result: ComponentResult) {
    if (typeof result === 'string' || result instanceof SafeString) return Promise.resolve(result);
    return result.catch(() => raw('failure')).finally(() => {});
}
function handleOldJSXResult(result: Element) {
    if (typeof result === 'string' || result instanceof SafeString) return Promise.resolve(result);
    return result.catch(() => raw('failure')).finally(() => {});
}
const annotated: Component<Props> = Native;
assert.equal(String(await handleOldComponentResult(annotated({ text: '<Tea>' }))), '<b>&lt;Tea&gt;</b>');
assert.equal(String(await handleOldJSXResult(<Native text="<Tea>" />)), '<b>&lt;Tea&gt;</b>');

// A structural simulation of the proposed broad result alias, without editing installed declarations.
type WiderResult = string | SafeString | PromiseLike<string | SafeString>;
function handleWiderResult(result: WiderResult) {
    if (typeof result === 'string' || result instanceof SafeString) return Promise.resolve(result);
    // @ts-expect-error A true PromiseLike need not have catch.
    const missingCatch = result.catch;
    // @ts-expect-error A true PromiseLike need not have finally.
    const missingFinally = result.finally;
    void missingCatch; void missingFinally;
    return Promise.resolve(result).catch(() => raw('failure')).finally(() => {});
}
assert.equal(String(await handleWiderResult(direct)), '<b>&lt;Tea&gt;</b>');

function lazy<T>(value: T): PromiseLike<T> {
    return { then(onfulfilled, onrejected) { return Promise.resolve(value).then(onfulfilled, onrejected); } };
}
const child: Child = lazy('<child>');
assert.equal(await renderToString(h('p', null, child)), '<p>&lt;child&gt;</p>');

const bad = () => lazy(4);
const BadArray = () => lazy([raw('one')]);
const badUnknown = (): PromiseLike<unknown> => lazy(raw('unknown'));
const goodRaw = () => '<em>trusted</em>';
if (false) {
    // @ts-expect-error Required prop.
    h(Native, {});
    // @ts-expect-error Wrong prop.
    jsx(Native, { text: 2 });
    // @ts-expect-error Invalid component result.
    h(bad, null);
    // @ts-expect-error PromiseLike arrays are not component markup.
    const badList = <BadArray />;
    // @ts-expect-error Unknown component result.
    h(badUnknown, null);
    void badList; void BadArray;
}
assert.equal(await renderToString(h(goodRaw, null)), '<em>trusted</em>');
assert.equal(await renderToString(h('section', null, h(goodRaw, null))), '<section>&lt;em&gt;trusted&lt;/em&gt;</section>');
console.log('native generic inference, broad aliases, tag Promise and raw-string behavior passed');
