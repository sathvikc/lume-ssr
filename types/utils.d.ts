export { SafeString, raw, escapeHtml, formatAttributes, formatStyle } from './index.js';

/** Whether the tag is one of the renderer's HTML void elements. */
export function isSelfClosing(tag: string): boolean;
/** Convert a camel-case property to kebab-case. */
export function camelToKebab(str: string): string;
