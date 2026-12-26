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

// Factories always supply an array; scalar-only children cannot be satisfied.
// Narrow array elements and tuple lengths remain caller responsibilities.
export type FactoryProps<P> = P extends unknown
    ? 'children' extends keyof P
        ? Child[] extends P['children'] ? P
            : [Extract<P['children'], readonly unknown[]>] extends [never] ? never : P
        : P
    : never;

// Automatic JSX and the compiler's createElement fallback cannot promise a
// key prop. Inspect only that property, retaining named props on indexed types.
export type KeylessProps<P> = P extends unknown
    ? {} extends { [K in keyof P as K extends 'key' ? K : never]: P[K] } ? P : never
    : never;

// Key-remapping also preserves explicitly declared fields on indexed props.
type JSXCallProps<P> = P extends unknown ? { [K in keyof P as K extends 'children' ? never : K]: P[K] } & {
        children?: Child | ('children' extends keyof P ? P['children'] : never);
        key?: string | number;
    } : never;
export type JSXPropsArgs<P, Tail extends unknown[]> = {} extends JSXCallProps<FactoryProps<Exclude<P, undefined>>>
    ? [props?: JSXCallProps<FactoryProps<Exclude<P, undefined>>> | null, ...tail: Tail]
    : [props: JSXCallProps<FactoryProps<Exclude<P, undefined>>>, ...tail: Tail];

