// Intentionally contains type-invalid JSX. Compile with noEmitOnError=false
// only for this local before/after diagnostic and runtime control.
import { renderToString } from 'lume-ssr';
const Scalar = ({ children }: { children: string }) => <p>{children.trim()}</p>;
const Optional = ({ children }: { children?: string }) => <p>{children?.trim()}</p>;
const List = ({ children }: { children: string[] }) => <p>{children.join(',')}</p>;
const scalar = () => <Scalar>hello</Scalar>;
const optional = () => <Optional />;
const single = () => <List>hello</List>;
for (const operation of [scalar, optional, single]) {
    try { console.log(operation.name, await renderToString(operation())); }
    catch (error) { console.log(operation.name, String(error)); }
}
console.log('direct', await renderToString(Scalar, { children: 'hello' }));
