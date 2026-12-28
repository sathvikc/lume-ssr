import {
    h, createElement, Fragment, raw, SafeString, renderToString,
    type Component, type ComponentResult, type Element
} from 'lume-ssr';
import { jsx, jsxs } from 'lume-ssr/jsx-runtime';
import { jsxDEV } from 'lume-ssr/jsx-dev-runtime';

type Props = { title: string };
function lazy<T>(value: T): PromiseLike<T> {
    return { then(onfulfilled, onrejected) { return Promise.resolve(value).then(onfulfilled, onrejected); } };
}
function markup(title: string): SafeString {
    const result = h('strong', null, title);
    if (!(result instanceof SafeString)) throw Error('expected synchronous markup');
    return result;
}
const Native = (async ({ title }: Props) => markup(title)) satisfies Component<Props>;
const AsyncLike: Component<Props> = ({ title }) => lazy(markup(title));
const props = { title: '<Stock>' };

// Native functions retain their exact inferred return type in direct factories.
const nativeResults: Promise<SafeString>[] = [
    h(Native, props), createElement(Native, props),
    jsx(Native, props), jsxs(Native, props), jsxDEV(Native, props)
];
for (const result of nativeResults) {
    const value = await result.catch(() => raw('failure')).finally(() => {});
    if (String(value) !== '<strong>&lt;Stock&gt;</strong>') throw Error('native inference changed');
}

// Broad component and JSX result types can now include a genuine thenable.
async function resolveComponentResult(result: ComponentResult) {
    if (typeof result === 'string' || result instanceof SafeString) return result;
    if (false) {
        // @ts-expect-error A then-only promise-like value has no guaranteed catch method.
        result.catch(() => {});
        // @ts-expect-error It also has no guaranteed finally method.
        result.finally(() => {});
    }
    return Promise.resolve(result).catch(() => raw('failure')).finally(() => {});
}
async function resolveJSXResult(result: Element) {
    if (typeof result === 'string' || result instanceof SafeString) return result;
    if (false) {
        // @ts-expect-error JSX.Element is the broad result type, not necessarily a native Promise.
        result.catch(() => {});
        // @ts-expect-error A genuine promise-like JSX result need not have finally.
        result.finally(() => {});
    }
    return await result;
}
const broad = [
    await resolveComponentResult(AsyncLike(props)),
    await resolveJSXResult(<AsyncLike title="<Stock>" />),
    await resolveComponentResult(Native(props)),
    await resolveJSXResult(<Native title="<Stock>" />)
];
if (broad.some(value => String(value) !== '<strong>&lt;Stock&gt;</strong>')) {
    throw Error('broad alias migration failed');
}

// HTML tags and Fragment still return SafeString or a native Promise.
const tag = h('p', null, AsyncLike(props));
const fragment = Fragment({ children: AsyncLike(props) });
if (tag instanceof SafeString || fragment instanceof SafeString) throw Error('expected native promises');
if (String(await tag.catch(() => raw('failure')).finally(() => {})) !== '<p><strong>&lt;Stock&gt;</strong></p>' ||
    String(await fragment.catch(() => raw('failure')).finally(() => {})) !== '<strong>&lt;Stock&gt;</strong>') {
    throw Error('native HTML tag or Fragment result changed');
}

const NumberResult = () => lazy(4);
const ArrayResult = () => lazy([raw('one')]);
const UnknownResult = (): PromiseLike<unknown> => lazy(raw('unknown'));
const InvalidThen = () => ({ then: 7 });
const BooleanResult = () => true;
if (false) {
    // @ts-expect-error Required props cannot be omitted.
    h(Native, {});
    // @ts-expect-error Wrong prop type in automatic factory.
    jsx(Native, { title: 2 });
    // @ts-expect-error Wrong prop type in JSX.
    const wrongProp = <AsyncLike title={2} />;
    // @ts-expect-error PromiseLike<number> is not component markup.
    h(NumberResult, null);
    // @ts-expect-error A promise-like array is not component markup.
    const wrongArray = <ArrayResult />;
    // @ts-expect-error PromiseLike<unknown> does not guarantee component markup.
    createElement(UnknownResult, null);
    // @ts-expect-error A non-callable then member is not a promise-like component result.
    const wrongThen = <InvalidThen />;
    // @ts-expect-error Plain booleans are not component markup.
    jsxDEV(BooleanResult, null);
    // @ts-expect-error A general thenable is not a rendered SafeString.
    const notMarkup: SafeString = lazy(markup('x'));
    void wrongProp; void wrongArray; void wrongThen; void notMarkup;
}
if (await renderToString(h(() => '<i>trusted</i>', null)) !== '<i>trusted</i>') {
    throw Error('trusted root string changed');
}
console.log('Native factory inference, broad alias migration and invalid result checks passed');
