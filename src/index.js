/**
 * Lume-SSR Main Exports
 */

export { h, Fragment, renderChildren } from './core/jsx.js';
export { renderToStream, Suspense, htmlResponse } from './core/stream.js';
export { renderSequence, sequenceResponse } from './core/sequence.js';
export { use, unuse } from './core/plugins.js';
export { enableA11yWarnings, disableA11yWarnings } from './core/a11y.js';
export {
    renderToString,
    renderArray,
    renderDocument,
    serializeState
} from './core/render.js';
export {
    escapeHtml,
    formatAttributes,
    formatStyle,
    raw,
    SafeString
} from './core/utils.js';

import { h, Fragment } from './core/jsx.js';
import { renderToString } from './core/render.js';

/**
 * Automatic JSX compilers import this fallback for a key after a spread.
 * Keep the explicit key out of component props, as the jsx runtime does.
 */
export function createElement(type, props, ...children) {
    const { key, ...rest } = props ?? {};
    return h(type, rest, ...children);
}

// Default export for convenience
export default { h, Fragment, renderToString };
