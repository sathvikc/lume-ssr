/**
 * Opt-in accessibility warnings, checked at render time on the server.
 * Implemented as an element plugin - zero cost unless enabled.
 */
import { use, unuse } from './plugins.js';

// Presence checks follow ordinary HTML attribute serialization. Inspect
// data descriptors so an accessor is not evaluated before the renderer reads it.
function hasAttribute(props, name) {
    if (!props || typeof props !== 'object') return false;
    for (const key of Object.getOwnPropertyNames(props)) {
        if (key.toLowerCase() !== name) continue;
        const descriptor = Object.getOwnPropertyDescriptor(props, key);
        if (!descriptor?.enumerable) continue;
        // A getter's value is unknown. A setter-only property is omitted.
        if (!('value' in descriptor)) {
            if (descriptor.get) return true;
            continue;
        }
        const value = descriptor.value;
        if (value !== null && value !== undefined && value !== false) return true;
    }
    return false;
}

// Reflect the first emitted tabindex, as the HTML parser keeps the first
// case-insensitive attribute. Avoid reading accessors or coercing unknown
// objects; the actual serializer owns those reads.
function positiveTabindex(props, keys) {
    if (!keys) return 0;
    for (const key of keys) {
        if (key.length !== 8 || key.toLowerCase() !== 'tabindex') continue;
        const descriptor = Object.getOwnPropertyDescriptor(props, key);
        if (!descriptor?.enumerable) continue;
        if (!('value' in descriptor)) {
            if (descriptor.get) return 0;
            continue;
        }
        const value = descriptor.value;
        if (value === null || value === undefined || value === false) continue;
        if (typeof value !== 'string' && typeof value !== 'number' &&
            typeof value !== 'bigint') return 0;
        // HTML's integer parser accepts ASCII whitespace, sign and a digit
        // prefix, unlike Number(). tabIndex reflects a signed Web IDL long.
        const digits = /^[\t\n\f\r ]*([+-]?[0-9]+)/.exec(String(value));
        const index = digits ? Number(digits[1]) : 0;
        return index > 0 && index <= 2147483647 ? index : 0;
    }
    return 0;
}

// Only string data properties become inline event attributes. The first
// emitted case-insensitive attribute wins; a getter is unknown.
function hasClickHandler(props, keys) {
    if (!keys) return false;
    for (const key of keys) {
        if (key.length !== 7 || !/^onclick$/i.test(key)) continue;
        const descriptor = Object.getOwnPropertyDescriptor(props, key);
        if (!descriptor?.enumerable) continue;
        if (!('value' in descriptor)) {
            if (descriptor.get) return false;
            continue;
        }
        if (typeof descriptor.value === 'string') return true;
    }
    return false;
}

// The HTML parser keeps the first emitted spelling of lang. Leave getters
// and coercible values to the serializer, since their output is unknown here.
function missingLang(props, keys) {
    if (!keys) return true;
    for (const key of keys) {
        if (key.toLowerCase() !== 'lang') continue;
        const descriptor = Object.getOwnPropertyDescriptor(props, key);
        if (!descriptor?.enumerable) continue;
        if (!('value' in descriptor)) {
            if (descriptor.get) return false;
            continue;
        }
        const value = descriptor.value;
        if (value === null || value === undefined || value === false) continue;
        return value === '' || value === true;
    }
    return true;
}

// This is a descriptive-title heuristic (WCAG H64), not the accessible
// name computation. The HTML parser uses the first emitted title.
function missingFrameTitle(props, keys) {
    if (!keys) return true;
    for (const key of keys) {
        if (key.toLowerCase() !== 'title') continue;
        const descriptor = Object.getOwnPropertyDescriptor(props, key);
        if (!descriptor?.enumerable) continue;
        if (!('value' in descriptor)) {
            if (descriptor.get) return false;
            continue;
        }
        const value = descriptor.value;
        if (value === null || value === undefined || value === false) continue;
        return value === true || (typeof value === 'string' && value.trim() === '');
    }
    return true;
}

/**
 * Run accessibility checks for one element, reporting through `warn`.
 * @param {string} tag
 * @param {object|null} props
 * @param {(message: string) => void} warn
 */
export function checkA11y(tag, props, warn) {
    const p = props || {};
    const htmlTag = typeof tag === 'string' ? tag.toLowerCase() : tag;

    if (htmlTag === 'img' && !hasAttribute(p, 'alt')) {
        warn('<img> is missing an alt attribute. Use alt="" for decorative images.');
    }

    if (htmlTag === 'a' && !hasAttribute(p, 'href')) {
        warn('<a> without href is not keyboard-accessible. Use <button> for actions.');
    }

    const keys = props && typeof props === 'object' ? Object.keys(props) : null;
    if (htmlTag === 'iframe' && missingFrameTitle(props, keys)) {
        warn('<iframe> needs a non-empty title attribute describing its content.');
    }
    if (htmlTag === 'html' && missingLang(props, keys)) {
        warn('<html> is missing a lang attribute (e.g. lang="en").');
    }
    const tabindex = positiveTabindex(props, keys);
    if (tabindex > 0) {
        warn(`Positive tabindex (${tabindex}) breaks natural tab order. Use 0 or -1.`);
    }

    if ((htmlTag === 'div' || htmlTag === 'span') && hasClickHandler(props, keys)) {
        warn(`Click handler on non-interactive <${htmlTag}>. Use <button> so keyboard and screen reader users can activate it.`);
    }
}

/**
 * Enable accessibility warnings during rendering.
 * @param {(message: string) => void} [handler] - defaults to console.warn
 */
export function enableA11yWarnings(handler) {
    const warn = handler || ((message) => console.warn(`[lume-ssr a11y] ${message}`));
    unuse('a11y');
    use({
        name: 'a11y',
        element(tag, props) {
            checkA11y(tag, props, warn);
        }
    });
}

export function disableA11yWarnings() {
    unuse('a11y');
}
