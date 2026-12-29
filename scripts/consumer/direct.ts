// Actual packed consumers check direct calls, not only TSX syntax.
import { h, createElement, renderToString, renderToStream, htmlResponse, sequenceResponse, raw, type Child, type Component } from 'lume-ssr';
import { h as classic } from 'lume-ssr/jsx';
import { renderToString as render } from 'lume-ssr/render';
import { jsx, jsxs } from 'lume-ssr/jsx-runtime';
import { jsxDEV } from 'lume-ssr/jsx-dev-runtime';
const Ticket = ({ id }: { id: number }) => h('p', null, id);
const Async = async ({ id }: { id: number }) => Ticket({ id });
const WholeDefault = ({ id }: { id: number } = { id: 5 }) => Ticket({ id });
const Defaults = ({ id = 7 }: { id?: number } = {}) => Ticket({ id });
const NoProps = () => 'plain';
const Dictionary = (props: Record<string, unknown>) => String(props.label);
const RequiredKey = ({ key }: { key: string }) => key.toUpperCase();
const ScalarChildren = ({ children }: { children: string }) => children.toUpperCase();
const KeyProbe = ({ key }: { key?: string | number }) => String(key ?? 'missing');
const Annotated: Component<{ id: number }> = Ticket;
const Box = ({ id, children }: { id: number; children: Child[] }) => h('p', null, id, ...children);
const Generic = <T extends string | number>({ value }: { value: T }) => h('p', null, value);
const Union = ({ value }: { value: string } | { value: number }) => h('p', null, value);
const ByName = ({ name }: { name: string }) => h('p', null, name);
async function choose(byId: boolean) {
    const selected = byId ? Ticket : ByName;
    const allProps = { id: 5, name: 'five' };
    const expected = byId ? '<p>5</p>' : '<p>five</p>';
    if (await renderToString(selected, allProps) !== expected ||
        await renderToString(h(selected, allProps)) !== expected ||
        await htmlResponse(selected, { props: allProps }).text() !== expected) throw new Error('Callable union');
    if (false) {
        // @ts-expect-error Only one of the possible callables accepts these props.
        renderToString(selected, { id: 5 });
        // @ts-expect-error Same for factory calls.
        h(selected, { name: 'five' });
        // @ts-expect-error Same for response calls.
        htmlResponse(selected, { props: { id: 5 } });
    }
}
await choose(true);
await choose(false);
const Controller = new AbortController();
const props: { id: number } = { id: 5 };
const opts = { signal: Controller.signal, progressive: false, nonce: 'test' };
for (const actual of [
    renderToString(Ticket, props), renderToString<{ id: number }>(Ticket, props),
    new Response(renderToStream<{ id: number }>(Ticket, props)).text(),
    htmlResponse<{ id: number }>(Ticket, { props }).text(), render(Annotated, props), renderToString(Async, props),
    new Response(renderToStream(Ticket, props, opts)).text(),
    htmlResponse(Async, { props, ...opts, status: 201 }).text(),
    renderToString(h(Ticket, props)), renderToString(classic(Ticket, props)),
    renderToString(createElement(Ticket, { ...props, key: 1 })),
    renderToString(jsx(Ticket, props, 'key')), renderToString(jsxs(Ticket, props)),
    renderToString(jsxDEV(Ticket, props, undefined, true, {}, undefined))
]) {
    if (await actual !== '<p>5</p>') throw new Error('Direct call output');
}
for (const actual of [renderToString(Defaults), new Response(renderToStream(Defaults, undefined, opts)).text(),
    htmlResponse(Defaults, opts).text(), renderToString(h(Defaults)), renderToString(jsx(Defaults, null))]) {
    if (await actual !== '<p>7</p>') throw new Error('Default props');
}
if (h(RequiredKey, { key: 'ok' }) !== 'OK' ||
    jsx(RequiredKey, { key: 'ok' }) !== 'OK' ||
    createElement(Dictionary, { label: 'ok', key: 1 }) !== 'ok' ||
    await renderToString(ScalarChildren, { children: 'ok' }) !== 'OK') throw new Error('Direct props contract');
if (h(KeyProbe, { key: 'classic' }) !== 'classic' ||
    createElement(KeyProbe, { key: 'fallback' }) !== 'missing' ||
    jsx(KeyProbe, {}, 'automatic') !== 'missing' ||
    String(await h('i', { key: 1 })) !== '<i></i>') throw new Error('Key contract');
if (await renderToString(NoProps) !== 'plain' || await htmlResponse(NoProps).text() !== 'plain') throw new Error('No props');
if (await renderToString(h(Box, props, '<text>')) !== '<p>5&lt;text&gt;</p>' ||
    await renderToString(jsx(Box, { ...props, children: '<text>' })) !== '<p>5&lt;text&gt;</p>' ||
    await renderToString(Box, { ...props, children: ['<text>'] }) !== '<p>5&lt;text&gt;</p>') throw new Error('Children contract');
if (await renderToString(Generic, { value: 'hello' }) !== '<p>hello</p>' ||
    await renderToString(h(Generic, { value: 3 })) !== '<p>3</p>' ||
    await renderToString(Union, { value: 5 }) !== '<p>5</p>') throw new Error('Generic props');
const markup: string = renderToString(raw('<b>trusted</b>'));
const promised: Promise<string> = renderToString(Promise.resolve(markup));
const unknownData: unknown = ['<p>', Promise.resolve(raw('ok')), '</p>'];
if (await promised !== markup || await renderToString(unknownData) !== '<p>ok</p>' ||
    await htmlResponse(['<p>', raw('ok'), '</p>']).text() !== '<p>ok</p>') throw new Error('Trusted root markup');
if (false) {
    // @ts-expect-error The renderer supplies {}, not the component whole-argument default.
    renderToString(WholeDefault);
    // @ts-expect-error A factory always constructs a props object.
    h(WholeDefault);
    // @ts-expect-error Explicit undefined would also become an empty object.
    renderToStream(WholeDefault, undefined);
    // @ts-expect-error Missing required props.
    renderToString(Ticket);
    // @ts-expect-error Props inferred from the component, never widened by the caller.
    renderToString(Ticket, { id: 'wrong' });
    // @ts-expect-error Missing required props in the compatibility subpath.
    render(Ticket, {});
    // @ts-expect-error Missing required props for a stream.
    renderToStream(Ticket);
    // @ts-expect-error Wrong prop for a stream.
    renderToStream(Ticket, { id: 'wrong' }, opts);
    // @ts-expect-error Stream options cannot replace required props.
    renderToStream(Ticket, undefined, opts);
    // @ts-expect-error Missing required response init.
    htmlResponse(Ticket);
    // @ts-expect-error Init must contain required props.
    htmlResponse(Ticket, opts);
    // @ts-expect-error Wrong response props.
    htmlResponse(Ticket, { props: { id: 'wrong' } });
    // @ts-expect-error Missing props in factory.
    h(Ticket);
    // @ts-expect-error Invalid props in factory.
    h(Ticket, { id: 'wrong' });
    // @ts-expect-error Null isn't a required props object.
    h(Ticket, null);
    // @ts-expect-error Wrong props in classic subpath.
    classic(Ticket, { id: 'wrong' });
    // @ts-expect-error The fallback strips key, so a required key cannot be fulfilled.
    createElement(RequiredKey, { key: 'ok' });
    // @ts-expect-error Automatic runtime positional key is not a component prop.
    jsx(RequiredKey, {}, 'ok');
    // @ts-expect-error A scalar-only child prop cannot receive the normalized array.
    h(ScalarChildren, { children: 'ok' });
    // @ts-expect-error The automatic runtime also normalizes children.
    jsx(ScalarChildren, { children: 'ok' });
    // @ts-expect-error The fallback also normalizes children.
    createElement(ScalarChildren, { children: 'ok' });
    // @ts-expect-error The development runtime also normalizes children.
    jsxDEV(ScalarChildren, { children: 'ok' });
    // @ts-expect-error Key does not replace required props.
    createElement(Ticket, { key: 1 });
    // @ts-expect-error Direct automatic factory also checks props.
    jsx(Ticket, { id: 'wrong' });
    // @ts-expect-error Direct multi-child factory checks props.
    jsxs(Ticket, {});
    // @ts-expect-error Direct dev factory checks props.
    jsxDEV(Ticket);
    // @ts-expect-error Direct render does not create children arrays.
    renderToString(Box, props);
    // @ts-expect-error Generic bound is retained.
    renderToString(Generic, { value: false });
    // @ts-expect-error Component union props fall outside both alternatives.
    h(Union, { value: false });
}

// Fetch metadata can come from a Response or a reusable class with accessors.
class Policy {
    get status() { return 403; }
    get statusText() { return 'Denied'; }
    get headers() { return { 'cache-control': 'private, no-store', 'content-security-policy': "script-src 'none'" }; }
}
for (const policy of [new Policy(), new Response(null, new Policy())]) {
    for (const result of [htmlResponse(() => h('p', null, '<user>'), policy),
        sequenceResponse(() => [h('p', null, '<user>')].values(), policy)]) {
        if (result.status !== 403 || result.statusText !== 'Denied' ||
            result.headers.get('cache-control') !== 'private, no-store' ||
            result.headers.get('content-security-policy') !== "script-src 'none'" ||
            await result.text() !== '<p>&lt;user&gt;</p>') throw new Error('Fetch metadata or body changed');
    }
}
