import { Fragment, h, raw, renderToString, htmlResponse, type Child, type Component } from 'lume-ssr';

/** Scalar props work when the function is invoked directly. JSX normalizes children to arrays. */
const Scalar = ({ children }: { children: string }) => <p>{children.trim()}</p>;
const OptionalScalar = ({ children }: { children?: string }) => <p>{children?.trim()}</p>;
const Strings = ({ children }: { children: string[] }) => <p>{children.join(',')}</p>;
const ReadonlyStrings = ({ children = [] }: { children?: readonly string[] }) => <p>{children.join(',')}</p>;
const Nested = ({ children }: { children: string[][] }) => <p>{children.map(row => row.join(','))}</p>;
const Numbers = ({ children }: { children: number[] }) => <p>{children.join(',')}</p>;
const Pair = ({ children }: { children: [string, string] }) => <p>{children.join(',')}</p>;
const Variadic = ({ children }: { children: [string, string, ...string[]] }) => <p>{children.join(',')}</p>;
const Tail = ({ children }: { children: [...string[], number] }) => <p>{children.join(',')}</p>;
const Annotated: Component<{ children: string[] }> = ({ children }) => <p>{children.join(',')}</p>;
const AnnotatedOptional: Component<{ children?: string[] }> = ({ children = [] }) => <p>{children.join(',')}</p>;
const AnnotatedReadonly: Component<{ children: readonly string[] }> = ({ children }) => <p>{children.join(',')}</p>;
const AnnotatedOptionalReadonly: Component<{ children?: readonly string[] }> = ({ children = [] }) => <p>{children.join(',')}</p>;
const AnnotatedPair: Component<{ children: [string, string] }> = ({ children }) => <p>{children.join(',')}</p>;
const AnnotatedVariadic: Component<{ children: [string, string, ...string[]] }> = ({ children }) => <p>{children.join(',')}</p>;
const AnnotatedNested: Component<{ children: string[][] }> = () => <p>nested</p>;
const Broad: Component<{ title: string }> = ({ title, children = [] }) =>
    <section title={title}>{children.map(child => <p>{child}</p>)}</section>;
const Union = (props: { mode: 'text'; children: string[] } | { mode: 'number'; children: number[] }) =>
    <p>{props.children.join(',')}</p>;
const Unknown = ({ children }: { children: unknown }) => <p>{Array.isArray(children) ? children.length : -1}</p>;

const input = '<img src=x> &copy;';
const spread = { children: input };
const values = [
    <Strings>{input}</Strings>,
    <Strings>one{'two'}</Strings>,
    <Strings {...spread} key="s" />,
    <ReadonlyStrings>{input}</ReadonlyStrings>,
    <ReadonlyStrings />,
    <Numbers>{42}</Numbers>,
    <Pair>one{'two'}</Pair>,
    <Variadic>one{'two'}{'three'}</Variadic>,
    <Tail>{['one', 2]}</Tail>,
    <Union mode="text">{input}</Union>,
    <Union mode="number">{42}</Union>,
    <Unknown>{input}</Unknown>,
    <Annotated>{input}</Annotated>,
    <Annotated {...spread} key="annotated" />,
    <AnnotatedOptional>one</AnnotatedOptional>,
    <AnnotatedOptional />,
    <AnnotatedReadonly>one</AnnotatedReadonly>,
    <AnnotatedOptionalReadonly>one</AnnotatedOptionalReadonly>,
    <AnnotatedOptionalReadonly />,
    <AnnotatedPair>one{'two'}</AnnotatedPair>,
    <AnnotatedVariadic>one{'two'}{'three'}</AnnotatedVariadic>
];
const expected = [
    '<p>&lt;img src=x&gt; &amp;copy;</p>',
    '<p>one,two</p>',
    '<p>&lt;img src=x&gt; &amp;copy;</p>',
    '<p>&lt;img src=x&gt; &amp;copy;</p>',
    '<p></p>', '<p>42</p>', '<p>one,two</p>', '<p>one,two,three</p>',
    '<p>one,2</p>', '<p>&lt;img src=x&gt; &amp;copy;</p>', '<p>42</p>', '<p>1</p>',
    '<p>&lt;img src=x&gt; &amp;copy;</p>', '<p>&lt;img src=x&gt; &amp;copy;</p>',
    '<p>one</p>', '<p></p>', '<p>one</p>', '<p>one</p>', '<p></p>',
    '<p>one,two</p>', '<p>one,two,three</p>'
];
for (let i = 0; i < values.length; i++) {
    if (await renderToString(values[i]) !== expected[i]) throw Error('Normalized children ' + i);
}
const content: Child[] = [null, [false, Promise.resolve(input)], raw('<b>trusted</b>')];
const page = <><Broad title="x" {...{children:content}} key={1} /><svg viewBox="0 0 1 1"><path d="M0 0" /></svg><my-widget data-label={input} /></>;
const html = await htmlResponse(page, { progressive: false }).text();
if (html !== '<section title="x"><p>&lt;img src=x&gt; &amp;copy;</p><p><b>trusted</b></p></section><svg viewBox="0 0 1 1"><path d="M0 0"></path></svg><my-widget data-label="&lt;img src=x&gt; &amp;copy;"></my-widget>') {
    throw Error('Broad async children and native attrs');
}
if (await renderToString(Scalar, { children: ' hello ' }) !== '<p>hello</p>' ||
    await renderToString(OptionalScalar) !== '<p></p>') throw Error('Direct scalar components');

function invalid() {
    // @ts-expect-error The JSX factory always supplies an array, even for one text child.
    const scalar = <Scalar>hello</Scalar>;
    // @ts-expect-error The same contract applies to explicit children props.
    const spreadScalar = <Scalar {...spread} key="s" />;
    // @ts-expect-error Optional scalar-only children are also incompatible with normalized [].
    const optionalScalar = <OptionalScalar />;
    // @ts-expect-error A scalar-only component must not be passed to the direct factory.
    h(Scalar, { children: 'hello' });
    // @ts-expect-error Required children cannot be omitted.
    const missing = <Strings />;
    // @ts-expect-error Narrow member types are preserved.
    const wrong = <Strings>{42}</Strings>;
    // @ts-expect-error A rendered element is not a string child.
    const element = <Strings><b>hi</b></Strings>;
    // @ts-expect-error An array is flattened, not passed as a single nested-array member.
    const narrowNested = <Nested>{['hello']}</Nested>;
    // @ts-expect-error A tuple still requires two children.
    const short = <Pair>hello</Pair>;
    // @ts-expect-error A variadic tuple with two required members is not an ordinary array.
    const shortVariadic = <Variadic>hello</Variadic>;
    // @ts-expect-error A variadic tuple must end in a number.
    const shortTail = <Tail>hello</Tail>;
    // @ts-expect-error Annotated Component intersections still require a string.
    const wrongAnnotated = <Annotated>{42}</Annotated>;
    // @ts-expect-error Required annotated children cannot be omitted.
    const missingAnnotated = <Annotated />;
    // @ts-expect-error Optional mutable annotated arrays retain the member type.
    const wrongOptionalAnnotated = <AnnotatedOptional>{42}</AnnotatedOptional>;
    // @ts-expect-error Required readonly annotated arrays retain the member type.
    const wrongReadonlyAnnotated = <AnnotatedReadonly>{42}</AnnotatedReadonly>;
    // @ts-expect-error Optional readonly annotated arrays reject a rendered element.
    const wrongOptionalReadonlyAnnotated = <AnnotatedOptionalReadonly><b>text</b></AnnotatedOptionalReadonly>;
    // @ts-expect-error Required tuple shape survives Component's Child[] intersection.
    const shortAnnotatedPair = <AnnotatedPair>one</AnnotatedPair>;
    // @ts-expect-error Required variadic tuple shape survives the intersection too.
    const shortAnnotatedVariadic = <AnnotatedVariadic>one</AnnotatedVariadic>;
    // @ts-expect-error A nested array is not passed as one normalized child.
    const narrowAnnotatedNested = <AnnotatedNested>{['hello']}</AnnotatedNested>;
    // @ts-expect-error Discriminants remain linked to their member types.
    const wrongUnion = <Union mode="number">text</Union>;
    // @ts-expect-error Other required props remain required.
    const missingTitle = <Broad>hello</Broad>;
    // @ts-expect-error Existing native attribute types remain checked.
    const badNative = <div draggable="invalid" />;
    void [scalar, spreadScalar, optionalScalar, missing, wrong, element, narrowNested, short, shortVariadic, shortTail, wrongAnnotated, missingAnnotated, wrongOptionalAnnotated, wrongReadonlyAnnotated, wrongOptionalReadonlyAnnotated, shortAnnotatedPair, shortAnnotatedVariadic, narrowAnnotatedNested, wrongUnion, missingTitle, badNative];
}
void invalid;
