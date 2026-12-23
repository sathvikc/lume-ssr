import type { Component, SafeString } from './index.js';
import { Fragment, JSX } from './jsx-runtime.js';

export function jsxDEV<T extends string | Component<any>>(
    type: T,
    props?: Record<string, unknown> | null,
    key?: string | number,
    isStaticChildren?: boolean,
    source?: unknown,
    self?: unknown
): T extends Component<any> ? ReturnType<T> : SafeString | Promise<SafeString>;

export { Fragment, JSX };
