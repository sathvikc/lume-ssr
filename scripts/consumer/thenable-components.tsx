import {
    h, createElement, Fragment, raw, SafeString, renderToString, renderToStream, htmlResponse,
    type Child, type Component, type Element
} from 'lume-ssr';
import { jsx, jsxs } from 'lume-ssr/jsx-runtime';
import { jsxDEV } from 'lume-ssr/jsx-dev-runtime';

const receipts: string[] = [];
let thenCalls = 0;
function lazy<T>(produce: () => T): PromiseLike<T> {
    return {
        then(onfulfilled, onrejected) {
            thenCalls++;
            return Promise.resolve().then(produce).then(onfulfilled, onrejected);
        }
    };
}
function markup(text: string): SafeString {
    const result = h('b', null, text);
    if (!(result instanceof SafeString)) throw Error('expected synchronous markup');
    return result;
}
type Props = { text: string };
const Label = ({ text }: Props): PromiseLike<SafeString> => lazy(() => markup(text));
const data: Props = { text: '<Tea>' };
const direct: PromiseLike<SafeString> = h(Label, data);
const created: PromiseLike<SafeString> = createElement(Label, data);
const automatic: PromiseLike<SafeString> = jsx(Label, data);
const staticChildren: PromiseLike<SafeString> = jsxs(Label, data);
const development: PromiseLike<SafeString> = jsxDEV(Label, data);
const annotated: Component<Props> = Label;
const root: Element = <Label text="<Tea>" />;
const nested = <main><Label text="<Tea>" /></main>;
receipts.push(await renderToString(direct));
receipts.push(await renderToString(created));
receipts.push(await renderToString(automatic));
receipts.push(await renderToString(staticChildren));
receipts.push(await renderToString(development));
receipts.push(await renderToString(root));
receipts.push(await renderToString(nested));
receipts.push(await renderToString(annotated, data));

const body = renderToStream(Label, data, { progressive: false });
receipts.push(await new Response(body).text());
receipts.push(await htmlResponse(Label, { props: data, progressive: false }).text());

const Raw = (): PromiseLike<string> => lazy(() => '<i>trusted</i>');
receipts.push(await renderToString(h(Raw, null)));
receipts.push(await renderToString(h('section', null, <Raw />)));
const child: Child = lazy(() => '<child>');
receipts.push(await renderToString(Fragment({ children: child })));
const renderPromise: Promise<string> = renderToString(Label(data));
receipts.push(await renderPromise.catch(() => 'failed').finally(() => {}));

const Native = (async ({ text }: Props) => markup(text)) satisfies Component<Props>;
const nativePromise: Promise<SafeString> = h(Native, data);
receipts.push(String(await nativePromise.catch(() => raw('failed')).finally(() => {})));
const enclosing = h('p', null, Label(data));
if (enclosing instanceof SafeString) throw Error('tag must return native Promise for thenable child');
receipts.push(String(await enclosing.catch(() => raw('failed')).finally(() => {})));
const expected = [
  '<b>&lt;Tea&gt;</b>', '<b>&lt;Tea&gt;</b>', '<b>&lt;Tea&gt;</b>', '<b>&lt;Tea&gt;</b>',
  '<b>&lt;Tea&gt;</b>', '<b>&lt;Tea&gt;</b>', '<main><b>&lt;Tea&gt;</b></main>', '<b>&lt;Tea&gt;</b>',
  '<b>&lt;Tea&gt;</b>', '<b>&lt;Tea&gt;</b>', '<i>trusted</i>', '<section>&lt;i&gt;trusted&lt;/i&gt;</section>',
  '&lt;child&gt;', '<b>&lt;Tea&gt;</b>', '<b>&lt;Tea&gt;</b>', '<p><b>&lt;Tea&gt;</b></p>'
];
if (JSON.stringify(receipts) !== JSON.stringify(expected)) throw Error(JSON.stringify(receipts));
if (thenCalls !== 15) throw Error('unexpected then calls: ' + thenCalls);
console.log(JSON.stringify({ receipts, thenCalls }));
