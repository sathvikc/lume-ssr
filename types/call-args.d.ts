import type { Child } from './index.js';

// Infer exclusively from the component, not the supplied props.
export type Callable = (props: any) => unknown;
type FirstProps<F extends Callable> = Parameters<F> extends [] ? {} : Parameters<F>[0];
// A runtime-selected union of functions must receive props safe for each
// possible function, without intersecting a single function's union props.
export type PropsOf<F extends Callable> =
    (F extends unknown ? (props: FirstProps<F>) => void : never) extends
        (props: infer P) => void ? P : never;
// The renderer supplies {}, not undefined, when props are omitted.
export type OptionalProps<P> = {} extends P ? true : false;
export type DirectArgs<P, O = never> = OptionalProps<P> extends true
    ? [props?: P, options?: O]
    : [props: Exclude<P, undefined>, options?: O];
// Unknown data remains supported, but a statically known callable must use
// the component overload, including a union that contains a callable.
export type NonCallable<T> = T & (Extract<T, Function> extends never ? unknown : never);

type JSXCallProps<P> = P extends unknown ? Omit<P, 'children'> & {
        children?: Child | ('children' extends keyof P ? P['children'] : never);
        key?: string | number;
    } : never;
export type JSXPropsArgs<P, Tail extends unknown[]> = {} extends JSXCallProps<Exclude<P, undefined>>
    ? [props?: JSXCallProps<Exclude<P, undefined>> | null, ...tail: Tail]
    : [props: JSXCallProps<Exclude<P, undefined>>, ...tail: Tail];

