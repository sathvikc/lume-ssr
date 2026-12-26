import { h, createElement, renderToString, type Child } from 'lume-ssr';

const Required = ({ key }: { key: string }) => <p>{key.toUpperCase()}</p>;
const Optional = ({ key }: { key?: string }) => <p>{key ?? 'missing'}</p>;
const Named = ({ id, children }: { id: string; children: Child[] }) => <p>{id}{children}</p>;
const Union = (props: { mode: 'key'; key: string } | { mode: 'id'; id: string }) =>
    <p>{props.mode === 'key' ? props.key : props.id}</p>;
const Dictionary = (props: Record<string, unknown>) => <p>{String(props.label)}</p>;
const Indexed = ({ id }: { id: string; [name: string]: unknown }) => <p>{id}</p>;
const IndexedOptional = ({ id, key }: { id: string; key?: string; [name: string]: unknown }) =>
    <p>{id}{key ?? ''}</p>;
const IndexedRequired = ({ id, key }: { id: string; key: string; [name: string]: unknown }) => <p>{id}{key}</p>;
const IndexedUndefined = ({ id, key }: { id: string; key: string | undefined; [name: string]: unknown }) =>
    <p>{id}{key}</p>;
const IndexedIntersection = ({ id }: { id: string } & Record<string, unknown>) => <p>{id}</p>;
const IndexedGeneric = <T extends string | number,>({ id }: { id: T; [name: string]: unknown }) => <p>{id}</p>;
const IndexedUnion = (props: ({ mode: 'key'; key: string } | { mode: 'id'; id: string }) & Record<string, unknown>) =>
    <p>{props.mode === 'id' ? props.id : props.key}</p>;
const spread = { key: 'spread' };
const named = { id: 'A&B' };

const checks = [
    [<Indexed id="ok" />, '<p>ok</p>'],
    [<Indexed {...named} key="ignored" />, '<p>A&amp;B</p>'],
    [<IndexedOptional id="ok" key="ignored" />, '<p>ok</p>'],
    [<IndexedIntersection id="ok" />, '<p>ok</p>'],
    [<IndexedGeneric id={42} />, '<p>42</p>'],
    [<IndexedUnion mode="id" id="ok" />, '<p>ok</p>'],
    [createElement(Indexed, { id: 'ok' }), '<p>ok</p>'],
    [createElement(IndexedOptional, { id: 'ok', key: 'ignored' }), '<p>ok</p>'],
    [createElement(IndexedGeneric, { id: 42 }), '<p>42</p>'],
    [h(IndexedRequired, { id: 'ok', key: 'direct' }), '<p>okdirect</p>'],
    [<Optional key="ignored" />, '<p>missing</p>'],
    [<Optional />, '<p>missing</p>'],
    [<Named {...named} key="ignored">+</Named>, '<p>A&amp;B+</p>'],
    [<Union mode="id" id="ok" key="ignored" />, '<p>ok</p>'],
    [<Dictionary label="ok" key="ignored" />, '<p>ok</p>'],
    [<div key="ignored">ok</div>, '<div>ok</div>'],
    [h(Required, { key: 'direct' }), '<p>DIRECT</p>'],
    [renderToString(Required, { key: 'direct' }), '<p>DIRECT</p>']
] as const;
for (const [actual, expected] of checks) {
    if (await renderToString(actual) !== expected) throw Error('Automatic key contract');
}
function invalid() {
    // @ts-expect-error Indexed ordinary required id must not disappear.
    const indexedMissing = <Indexed />;
    // @ts-expect-error Indexed ordinary required id retains its type.
    const indexedWrong = <Indexed id={42} />;
    // @ts-expect-error Indexed required key is still forbidden.
    const indexedRequired = <IndexedRequired id="ok" key="x" />;
    // @ts-expect-error Required property is not optional just because undefined is a value.
    const indexedUndefined = <IndexedUndefined id="ok" key="x" />;
    // @ts-expect-error Indexed union's key branch is still forbidden.
    const indexedUnion = <IndexedUnion mode="key" key="x" />;
    // @ts-expect-error Indexed generic still requires an id.
    const indexedGeneric = <IndexedGeneric />;
    // @ts-expect-error A required indexed id remains required in direct fallback.
    createElement(Indexed, {});
    // @ts-expect-error The direct fallback preserves indexed id type.
    createElement(Indexed, { id: 42 });
    // @ts-expect-error Required special key remains forbidden in direct fallback.
    createElement(IndexedRequired, { id: 'ok', key: 'x' });
    // @ts-expect-error Required possibly-undefined key remains forbidden.
    createElement(IndexedUndefined, { id: 'ok', key: 'x' });
    // @ts-expect-error Classic/direct factory props must not lose required indexed fields.
    h(Indexed, {});
    void [indexedMissing, indexedWrong, indexedRequired, indexedUndefined, indexedUnion, indexedGeneric];
    // @ts-expect-error The compiler separates the special key from component props.
    const explicit = <Required key="explicit" />;
    // @ts-expect-error Spread-only forwarding is not a stable automatic JSX contract.
    const spreadOnly = <Required {...spread} />;
    // @ts-expect-error Key after a spread can use the compiler's keyless fallback.
    const spreadAfter = <Required {...spread} key="after" />;
    // @ts-expect-error Required key cannot be satisfied in this union branch.
    const union = <Union mode="key" key="explicit" />;
    // @ts-expect-error Ordinary required props remain required.
    const missing = <Named key="ignored">+</Named>;
    void [explicit, spreadOnly, spreadAfter, union, missing];
}
void invalid;
