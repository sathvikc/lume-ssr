import type { Component, HTMLAttributes, SafeString } from './index.js';

export function jsx<T extends string | Component<any>>(
    type: T,
    props?: Record<string, unknown> | null,
    key?: string | number
): T extends Component<any> ? ReturnType<T> : SafeString | Promise<SafeString>;

export const jsxs: typeof jsx;

export { Fragment } from './index.js';

export namespace JSX {
    type Element = import('./index.js').Element;
    type LibraryManagedAttributes<C, P> = import('./index.js').h.JSX.LibraryManagedAttributes<C, P>;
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
