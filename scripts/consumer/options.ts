// Named public types let a downstream library declare its own helpers
// without copying a private shape or extracting the wrong overload.
import { h, raw, htmlResponse, renderToStream } from 'lume-ssr';
import type { HtmlResponseOptions, StreamOptions, DocumentOptions, DocumentSlot, SyncDocumentSlot } from 'lume-ssr';
import { renderDocument } from 'lume-ssr/render';
import type { DocumentOptions as SubpathDocumentOptions, DocumentSlot as SubpathSlot,
    SyncDocumentSlot as SubpathSyncSlot } from 'lume-ssr/render';

type PageProps = { title: string };
type OptionalProps = { title?: string };
const Page = ({ title }: PageProps) => h('h1', null, title);
const OptionalPage = ({ title = 'Optional' }: OptionalProps) => h('h1', null, title);

export function report(init: HtmlResponseOptions<PageProps>): Response {
    return htmlResponse(Page, init);
}
export function optionalReport(init: HtmlResponseOptions<OptionalProps> = {}): Response {
    return htmlResponse(OptionalPage, init);
}
export function stream(title: string, options: StreamOptions = {}): ReadableStream<Uint8Array> {
    return renderToStream(Page, { title }, options);
}
export function document(options: DocumentOptions<SyncDocumentSlot>): string {
    return renderDocument(options);
}
export function asyncDocument(options: DocumentOptions): string | Promise<string> {
    return renderDocument(options);
}
export const slots: DocumentSlot = ['<p>Trusted</p>', Promise.resolve([h('b', null, 'A&B')])];
export const syncSlots: SyncDocumentSlot = [raw('<p>A&amp;B</p>')] as const;
export const subpathOptions: SubpathDocumentOptions<SubpathSyncSlot> = { body: syncSlots };
export const subpathSlots: SubpathSlot = slots;

const requiredOptions: HtmlResponseOptions<PageProps> = {
    props: { title: '<report>' }, status: 201, headers: { 'x-test': 'yes' }, progressive: false
};
const noProps: HtmlResponseOptions = { status: 200, progressive: false };
const optional: HtmlResponseOptions<OptionalProps> = { progressive: false };
const response = report(requiredOptions);
if (response.status !== 201 || response.headers.get('x-test') !== 'yes' ||
    !(await response.text()).includes('&lt;report&gt;')) throw Error('required response');
if (!(await optionalReport(optional).text()).includes('Optional')) throw Error('optional response');
if (!(await htmlResponse(h('p', null, 'Ready'), noProps).text()).includes('Ready')) throw Error('pre-rendered response');
if (!(await new Response(stream('Title', { progressive: false })).text()).includes('Title')) throw Error('stream');
if (!document(subpathOptions).includes('A&amp;B')) throw Error('sync document');
if (!(await asyncDocument({ body: subpathSlots })).includes('A&amp;B')) throw Error('async document');

// Compile, but do not execute invalid calls.
function negatives() {
    // @ts-expect-error Required page props must not disappear in a reusable options object.
    const missingProps: HtmlResponseOptions<PageProps> = { status: 200 };
    // @ts-expect-error Wrong required prop value.
    const wrongProps: HtmlResponseOptions<PageProps> = { props: { title: 123 } };
    // @ts-expect-error Cannot call a required route helper without props.
    report({ progressive: false });
    // @ts-expect-error Optional props are still checked.
    optionalReport({ props: { title: false } });
    // @ts-expect-error Unknown stream option types are not widened.
    stream('Hi', { progressive: 'false' });
    // @ts-expect-error Synchronous document helper cannot accept a promise, even in an array.
    document({ body: [Promise.resolve('late')] });
    // @ts-expect-error Document slots do not accept numbers.
    asyncDocument({ body: 42 });
    // @ts-expect-error Generic document options are restricted to document slots.
    const wrongDocument: DocumentOptions<number> = { body: 1 };
}

const viewportDoc: string = document({ viewport: 'width=device-width, viewport-fit=cover' });
if (!viewportDoc.includes('viewport-fit=cover') || document({ viewport: false }).includes('name="viewport"')) throw Error('viewport options');
const viewportAsync: Promise<string> = renderDocument({ viewport: false, body: Promise.resolve('ready') });
if (!(await viewportAsync).includes('ready')) throw Error('async viewport');
function invalidViewport() {
    // @ts-expect-error Only a string or false is accepted.
    document({ viewport: true });
    // @ts-expect-error Viewport is not an asynchronous document slot.
    asyncDocument({ viewport: Promise.resolve('width=device-width') });
    // @ts-expect-error Viewport content is not trusted markup.
    document({ viewport: raw('width=device-width') });
}
