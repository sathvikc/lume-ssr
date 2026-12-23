import type { JSXPropsArgs, PropsOf } from './call-args.js';
import type { Component, SafeString } from './index.js';
import { Fragment, JSX } from './jsx-runtime.js';

type DevArgs = [key?: string | number, isStaticChildren?: boolean, source?: unknown, self?: unknown];
export function jsxDEV<F extends Component<any>>(type: F, ...args: JSXPropsArgs<PropsOf<F>, DevArgs>): ReturnType<F>;
export function jsxDEV(type: string, props?: Record<string, unknown> | null, ...args: DevArgs): SafeString | Promise<SafeString>;

export { Fragment, JSX };
