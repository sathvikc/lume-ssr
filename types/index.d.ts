/**
 * Type definitions for lume-ssr.
 */

export class SafeString {
    private readonly str: string;
    constructor(str: string);
    toString(): string;
}

/** Anything that can appear as a JSX child. */
export type Child = ResolvedChild | PromiseLike<ResolvedChild>;
type ResolvedChild =
    | string
    | number
    | boolean
    | null
    | undefined
    | SafeString
    | Child[];

/** The result of rendering a JSX element. */
export type Element = ComponentResult;
type RenderedElement = SafeString | Promise<SafeString>;

/** What a component may return. */
export type ComponentResult = Markup | Promise<Markup>;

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
    disabled?: boolean;
    checked?: boolean;
    required?: boolean;
    readonly?: boolean;
    selected?: boolean;
    draggable?: boolean | 'true' | 'false';
    spellcheck?: boolean | '' | 'true' | 'false';
    contenteditable?: boolean | '' | 'true' | 'false' | 'plaintext-only';
    dangerouslySetInnerHTML?: { __html: string };
    children?: Child | Child[];
    key?: string | number;
    [attr: string]: unknown;
}

import type { Callable, PropsOf, OptionalProps, DirectArgs, NonCallable, JSXPropsArgs, KeylessProps } from './call-args.js';

export function h<F extends Component<any>>(type: F, ...args: JSXPropsArgs<PropsOf<F>, Child[]>): ReturnType<F>;
export function h(type: string, props?: Record<string, unknown> | null, ...children: Child[]): RenderedElement;

/** Automatic JSX fallback for an explicit key after a spread. */
export function createElement<F extends Component<any>>(type: F, ...args: JSXPropsArgs<KeylessProps<PropsOf<F>>, Child[]>): ReturnType<F>;
export function createElement(type: string, props?: Record<string, unknown> | null, ...children: Child[]): RenderedElement;

export function Fragment(props?: { children?: Child | Child[] }): RenderedElement;

/** Render a list of children; Promise when any child is async. */
export function renderChildren(children: Child[]): string | Promise<string>;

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
export function renderArray<T>(items: T[], renderFn: (item: T) => Markup): string;
export function renderArray<T>(
    items: T[],
    renderFn: (item: T) => MarkupInput
): string | Promise<string>;

/** Serialize JSON into a non-executable script element. */
export function serializeState(state: unknown, options?: { id?: string }): SafeString;

type SyncDocumentSlot = Markup | readonly SyncDocumentSlot[];
type DocumentSlot = Markup | readonly DocumentSlot[] | PromiseLike<DocumentSlot>;

interface DocumentOptions<T> {
    head?: T;
    body?: T;
    scripts?: T;
    lang?: string;
    htmlAttrs?: Record<string, unknown>;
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

/**
 * Render to a web-standard ReadableStream of UTF-8 bytes. Pass a component
 * function to register boundaries. The shell arrives first. Abort errors
 * the output with signal.reason. Pass a signal to application work separately.
 * Set progressive to false for fully buffered output. nonce is applied to
 * the renderer-generated swap scripts; CSP headers are the caller's job.
 * Unregistered buffered recovery follows eager application promises.
 */
type StreamOptions = { signal?: AbortSignal; progressive?: boolean; nonce?: string };
export function renderToStream<F extends Callable>(
    component: F, ...args: DirectArgs<PropsOf<F>, StreamOptions>
): ReadableStream<Uint8Array>;
export function renderToStream<P>(
    component: Component<P>, ...args: NoInfer<DirectArgs<P, StreamOptions>>
): ReadableStream<Uint8Array>;
export function renderToStream<T>(
    component: NonCallable<T>, props?: Record<string, unknown>, options?: StreamOptions
): ReadableStream<Uint8Array>;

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
 * Render a component into a web-standard Response with text/html headers.
 * Streams Suspense boundaries automatically.
 */
type HtmlInit = ResponseInit & StreamOptions;
type ResponseArgs<P> = OptionalProps<P> extends true
    ? [init?: HtmlInit & { props?: P }]
    : [init: HtmlInit & { props: Exclude<P, undefined> }];
export function htmlResponse<F extends Callable>(
    component: F, ...args: ResponseArgs<PropsOf<F>>
): Response;
export function htmlResponse<P>(
    component: Component<P>, ...args: NoInfer<ResponseArgs<P>>
): Response;
export function htmlResponse<T>(
    component: NonCallable<T>, init?: HtmlInit & { props?: Record<string, unknown> }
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

// JSX can supply one child before h normalizes it to an array. Only
// adapt the general Child[] contract, preserving narrower declarations.
type JSXChildren<T> = [T] extends [Child[] | undefined]
    ? Child[] extends T ? T | Child : T
    : T;

export namespace h {
    namespace JSX {
        type Element = import('./index.js').Element;
        type LibraryManagedAttributes<C, P> = {
            [K in keyof P]: K extends 'children' ? JSXChildren<P[K]> : P[K];
        };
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
