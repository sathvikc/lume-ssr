/**
 * Type definitions for lume-ssr.
 */

export class SafeString {
    private readonly str: string;
    constructor(str: string);
    toString(): string;
}

/** A text, number, boolean, null, undefined, SafeString, nested readonly or mutable child array, or a promise-like value resolving to one of these. Text is escaped. */
export type Child = ResolvedChild | PromiseLike<ResolvedChild>;
type ResolvedChild =
    | string
    | number
    | boolean
    | null
    | undefined
    | SafeString
    | readonly Child[];

/** The result of rendering a JSX element. */
export type Element = ComponentResult;
type RenderedElement = SafeString | Promise<SafeString>;

/** A trusted HTML string or SafeString, or a promise-like value resolving to either. Put dynamic text inside elements or Fragment. */
export type ComponentResult = Markup | PromiseLike<Markup>;

/** A component is a plain function from props to markup. */
export type Component<P = {}> = (props: P & { children?: Child[] }) => ComponentResult;

/** Common HTML attributes. Permissive by design: any attribute is allowed. */
export interface HTMLAttributes {
    id?: string;
    class?: string;
    className?: string;
    htmlFor?: string;
    style?: string | Record<string, string | number>;
    title?: string;
    lang?: string;
    dir?: string;
    hidden?: boolean | '' | 'hidden' | 'until-found';
    tabindex?: number | string;
    role?: string;
    href?: string;
    src?: string;
    alt?: string;
    type?: string;
    name?: string;
    value?: string | number;
    placeholder?: string;
    disabled?: boolean | '' | 'disabled';
    checked?: boolean | '' | 'checked';
    required?: boolean | '' | 'required';
    readonly?: boolean | '' | 'readonly';
    selected?: boolean | '' | 'selected';
    draggable?: boolean | 'true' | 'false';
    spellcheck?: boolean | '' | 'true' | 'false';
    contenteditable?: boolean | '' | 'true' | 'false' | 'plaintext-only';
    dangerouslySetInnerHTML?: { __html: string };
    children?: Child | Child[];
    key?: string | number;
    [attr: string]: unknown;
}

import type { Callable, PropsOf, OptionalProps, DirectArgs, NonCallable, JSXPropsArgs, KeylessProps, FactoryProps } from './call-args.js';

export function h<F extends Component<any>>(type: F, ...args: JSXPropsArgs<PropsOf<F>, Child[]>): ReturnType<F>;
export function h(type: string, props?: Record<string, unknown> | null, ...children: Child[]): RenderedElement;

/** Automatic JSX fallback for an explicit key after a spread. */
export function createElement<F extends Component<any>>(type: F, ...args: JSXPropsArgs<KeylessProps<PropsOf<F>>, Child[]>): ReturnType<F>;
export function createElement(type: string, props?: Record<string, unknown> | null, ...children: Child[]): RenderedElement;

export function Fragment(props?: { children?: Child | Child[] }): RenderedElement;

/** Render a list of children; Promise when any child is async. */
export function renderChildren(children: readonly Child[]): string | Promise<string>;

/** Plain strings here are trusted HTML. Put data inside h() or Fragment. */
export function renderToString(component: string | SafeString): string;
export function renderToString<T extends PromiseLike<unknown>>(component: NonCallable<T>): Promise<string>;
export function renderToString<F extends Callable>(
    component: F, ...args: DirectArgs<PropsOf<F>>
): string | Promise<string>;
export function renderToString<P>(
    component: Component<P>, ...args: NoInfer<DirectArgs<P>>
): string | Promise<string>;
export function renderToString<T>(
    component: NonCallable<T>, props?: Record<string, unknown>
): string | Promise<string>;

type Markup = string | SafeString;
type MarkupInput = Markup | PromiseLike<Markup>;

/** Callback strings are trusted HTML. Empty lists always return a string. */
export function renderArray<T>(items: readonly T[], renderFn: (item: T) => Markup): string;
export function renderArray<T>(
    items: readonly T[],
    renderFn: (item: T) => MarkupInput
): string | Promise<string>;

/** Serialize JSON into a non-executable script element. */
export function serializeState(state: unknown, options?: { id?: string }): SafeString;

/** A trusted HTML string, SafeString, or nested readonly arrays of them. */
export type SyncDocumentSlot = Markup | readonly SyncDocumentSlot[];
/** A document slot also accepts promise-like values, including inside arrays. */
export type DocumentSlot = Markup | readonly DocumentSlot[] | PromiseLike<DocumentSlot>;

/** Document slots and attributes. Use SyncDocumentSlot when a synchronous string is required. */
export interface DocumentOptions<T extends DocumentSlot = DocumentSlot> {
    /** Trusted content inside the document head. */
    head?: T;
    /** Trusted body content. */
    body?: T;
    /** Trusted markup after body content. */
    scripts?: T;
    /** Document language; defaults to en. */
    lang?: string;
    /** Viewport meta content; false omits the generated tag. Defaults to width=device-width, initial-scale=1.0. */
    viewport?: string | false;
    /** Attributes for the html element, excluding lang. */
    htmlAttrs?: Record<string, unknown>;
    /** Attributes for the body element. */
    bodyAttrs?: Record<string, unknown>;
}

/** Slot strings are trusted HTML. Root and body attributes follow formatAttributes; lang is separate. */
export function renderDocument(options?: DocumentOptions<SyncDocumentSlot>): string;
export function renderDocument(options: DocumentOptions<DocumentSlot> & (
    { head: PromiseLike<DocumentSlot> } |
    { body: PromiseLike<DocumentSlot> } |
    { scripts: PromiseLike<DocumentSlot> }
)): Promise<string>;
export function renderDocument(options?: DocumentOptions<DocumentSlot>): string | Promise<string>;

/** Mark a string as trusted HTML so it bypasses escaping. */
export function raw(str: string | SafeString): SafeString;

/** Options for a streamed render; the caller controls CSP and cooperative application cancellation. */
export type StreamOptions = {
    /** Abort body reads with signal.reason. Pass this separately to application work. */
    signal?: AbortSignal;
    /** Set false for fully resolved output with no generated swap scripts. */
    progressive?: boolean;
    /** Fresh request-specific CSP nonce for generated scripts. */
    nonce?: string;
};

/**
 * Render to a web-standard ReadableStream of UTF-8 bytes. Pass a component
 * function to register boundaries. The shell arrives first. Abort errors
 * the output with signal.reason. Pass a signal to application work separately.
 * Set progressive to false for fully buffered output. nonce is applied to
 * the renderer-generated swap scripts; CSP headers are the caller's job.
 * Unregistered buffered recovery follows eager application promises.
 */
export function renderToStream<F extends Callable>(
    component: F, ...args: DirectArgs<PropsOf<F>, StreamOptions>
): ReadableStream<Uint8Array>;
export function renderToStream<P>(
    component: Component<P>, ...args: NoInfer<DirectArgs<P, StreamOptions>>
): ReadableStream<Uint8Array>;
export function renderToStream<T>(
    component: NonCallable<T>, props?: Record<string, unknown>, options?: StreamOptions
): ReadableStream<Uint8Array>;

/** Lazy fragments and request cancellation for an ordered sequence. */
interface SequenceCallbacks<T> {
    signal?: AbortSignal;
    before?: (signal: AbortSignal) => Child;
    render?: (value: T, signal: AbortSignal) => Child;
    after?: (signal: AbortSignal) => Child;
}

/** A mapper is required when the source produces values other than children. */
export type SequenceOptions<T = Child> = SequenceCallbacks<T> &
    ([T] extends [Child] ? {} : { render: (value: T, signal: AbortSignal) => Child });

/** Native Response metadata and ordered sequence callbacks. */
export type SequenceResponseOptions<T = Child> = ResponseInit & SequenceOptions<T>;

/** Render ordered, fully resolved fragments from a synchronous or asynchronous iterator on demand. A mapper is required for non-child values. */
export function renderSequence<T>(open: (signal: AbortSignal) => Iterator<T> | AsyncIterator<T>, options: SequenceCallbacks<T> & { render: (value: T, signal: AbortSignal) => Child }): ReadableStream<Uint8Array>;
export function renderSequence<T extends Child>(open: (signal: AbortSignal) => Iterator<T> | AsyncIterator<T>, options?: SequenceCallbacks<T>): ReadableStream<Uint8Array>;

/** Like renderSequence, with native Fetch response metadata and a default HTML content type. */
export function sequenceResponse<T>(open: (signal: AbortSignal) => Iterator<T> | AsyncIterator<T>, init: ResponseInit & SequenceCallbacks<T> & { render: (value: T, signal: AbortSignal) => Child }): Response;
export function sequenceResponse<T extends Child>(open: (signal: AbortSignal) => Iterator<T> | AsyncIterator<T>, init?: ResponseInit & SequenceCallbacks<T>): Response;

/**
 * Streams a fallback immediately and swaps in async content when it resolves.
 * Transparent inside renderToString or when children are synchronous.
 */
export function Suspense(props: {
    fallback?: Child;
    children?: Child | Child[];
    onError?: (err: unknown) => Child;
}): RenderedElement;

/** Enable render-time accessibility warnings (defaults to console.warn). */
export function enableA11yWarnings(handler?: (message: string) => void): void;
export function disableA11yWarnings(): void;

/** An element plugin: inspect or transform every HTML element at render time. */
export interface Plugin {
    name: string;
    element?(
        tag: string,
        props: Record<string, unknown> | null,
        children: Child[]
    ): void | {
        tag?: string;
        props?: Record<string, unknown>;
        children?: Child[];
    };
}

/** Register a plugin. Returns a function that unregisters it. */
export function use(plugin: Plugin): () => void;

/** Unregister a plugin by name. */
export function unuse(name: string): void;

/**
 * Native ResponseInit, stream options and component props.
 * Props are required when the component does not accept an empty object.
 * @example
 * ```ts
 * const options: HtmlResponseOptions<{ title: string }> = {
 *     props: { title: 'Stock' }, progressive: false, status: 200
 * };
 * ```
 */
export type HtmlResponseOptions<P = Record<string, unknown>> = ResponseInit & StreamOptions &
    (OptionalProps<P> extends true ? { props?: P } : { props: Exclude<P, undefined> });
type ResponseArgs<P> = OptionalProps<P> extends true
    ? [init?: HtmlResponseOptions<P>]
    : [init: HtmlResponseOptions<P>];

/**
 * Render a component into a web-standard Response with text/html headers.
 * Streams Suspense boundaries automatically. See {@link HtmlResponseOptions}
 * for typed response metadata, stream settings and props.
 */
export function htmlResponse<F extends Callable>(
    component: F, ...args: ResponseArgs<PropsOf<F>>
): Response;
export function htmlResponse<P>(
    component: Component<P>, ...args: NoInfer<ResponseArgs<P>>
): Response;
export function htmlResponse<T>(
    component: NonCallable<T>, init?: HtmlResponseOptions
): Response;

export function escapeHtml(str: string | SafeString): string;
export function escapeHtml<T>(str: T): T;
export function formatAttributes(props: Record<string, unknown>): string;
export function formatStyle(styleObj: Record<string, string | number>): string;

declare const _default: {
    h: typeof h;
    Fragment: typeof Fragment;
    renderToString: typeof renderToString;
};
export default _default;

// JSX can supply one child before h normalizes it to an array. Preserve
// tuple cardinality and accept readonly input because the factory produces
// a new mutable array. Accept a single compatible non-array member. Nested
// arrays are flattened, not passed as one member. Indexed access preserves
// the element of intersections such as string[] & Child[] from Component.
type NormalizedAway = readonly unknown[] | null | undefined | boolean;
type StableChild = Exclude<Child, NormalizedAway>;
// A broad list can consume every flattened Child. Narrow lists only gain
// readonly arrays whose leaves survive flattening/filtering as supplied.
type ReadonlyListInput<T extends readonly unknown[]> = Child[] extends T
    ? readonly Child[] : readonly Extract<Exclude<T[number], NormalizedAway>, StableChild>[];
// TS5.4 can retain impossible primitive/array intersections in annotated
// Component tuples. Ignore those, but refuse object slots that are arrays
// (even if structurally thenable), because the factory would flatten them.
type StableSlots<T> = 0 extends (1 & T) ? false
    : [T] extends [StableChild]
        ? [Exclude<Extract<T, readonly unknown[]>, string | number>] extends [never] ? true : false
        : false;
// Retain tuple positions: no any, nested arrays or filtered slots in new
// readonly inputs. For finite optional tuples allow the full required shape
// or one safe omitted trailing slot, not explicit undefined placeholders.
type ReadonlyTupleInput<T extends readonly unknown[]> =
    StableSlots<T[number]> extends true ? Readonly<T>
    : number extends T['length'] ? never
    : StableSlots<Required<T>[number]> extends true
        ? Readonly<Required<T>> | (Required<T> extends readonly [...infer Prefix, unknown]
            ? Prefix extends T ? readonly [...Prefix] : never
            : never)
        : never;
type JSXChildren<T> = T extends readonly unknown[]
    ? T[number][] extends T
        ? T | Exclude<T[number], readonly unknown[]> | ReadonlyListInput<T>
        : T | ReadonlyTupleInput<T>
    : T;

type ManagedFactoryProps<P> = P extends unknown ? {
    [K in keyof P]: K extends 'children' ? JSXChildren<P[K]> : P[K];
} : never;

export namespace h {
    namespace JSX {
        type Element = import('./index.js').Element;
        type LibraryManagedAttributes<C, P> = ManagedFactoryProps<FactoryProps<P>>;
        interface ElementChildrenAttribute {
            children: {};
        }
        interface IntrinsicAttributes {
            key?: string | number;
        }
        interface IntrinsicElements {
            [tagName: string]: import('./index.js').HTMLAttributes;
        }
    }
}
