import { type Component } from 'lume-ssr';
const Strings: Component<{ children: string[] }> = ({ children }) => <p>{children.join(',')}</p>;
const Readonly: Component<{ children?: readonly string[] }> = ({ children = [] }) => <p>{children.join(',')}</p>;
const one = <Strings>hello</Strings>;
const two = <Readonly>hello</Readonly>;
