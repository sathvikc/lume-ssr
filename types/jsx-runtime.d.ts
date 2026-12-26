import type { JSXPropsArgs, PropsOf, KeylessProps } from './call-args.js';
import type { Component, HTMLAttributes, SafeString } from './index.js';

export function jsx<F extends Component<any>>(type: F, ...args: JSXPropsArgs<PropsOf<F>, [key?: string | number]>): ReturnType<F>;
export function jsx(type: string, props?: Record<string, unknown> | null, key?: string | number): SafeString | Promise<SafeString>;

export const jsxs: typeof jsx;

export { Fragment } from './index.js';

export namespace JSX {
    type Element = import('./index.js').Element;
    // The compiler may put key in a positional argument or use createElement.
    // Neither guarantees it reaches the component. Classic h remains separate.
    type LibraryManagedAttributes<C, P> = import('./index.js').h.JSX.LibraryManagedAttributes<C, KeylessProps<P>>;
    interface ElementChildrenAttribute {
        children: {};
    }
    interface IntrinsicAttributes {
        key?: string | number;
    }
    interface IntrinsicElements {
        [tagName: string]: HTMLAttributes;
    }
}
