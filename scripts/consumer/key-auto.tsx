import { h, renderToString, type Child } from 'lume-ssr';

const Required = ({ key }: { key: string }) => <p>{key.toUpperCase()}</p>;
const Optional = ({ key }: { key?: string }) => <p>{key ?? 'missing'}</p>;
const Named = ({ id, children }: { id: string; children: Child[] }) => <p>{id}{children}</p>;
const Union = (props: { mode: 'key'; key: string } | { mode: 'id'; id: string }) =>
    <p>{props.mode === 'key' ? props.key : props.id}</p>;
const Dictionary = (props: Record<string, unknown>) => <p>{String(props.label)}</p>;
const spread = { key: 'spread' };
const named = { id: 'A&B' };

const checks = [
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
