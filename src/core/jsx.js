import { isThenable, joinAsync, observeDiscardedPromises, resolvedArrayPath } from './async.js';
import { formatAttributes, isSelfClosing, escapeHtml, SafeString } from './utils.js';
import { registeredPlugins, applyElementPlugins } from './plugins.js';
import { activeBoundaries } from './registration.js';

// Tag names must look like real HTML/SVG/custom-element tags. Case is
// preserved so SVG tags like <feGaussianBlur> render correctly.
const VALID_TAG_NAME = /^[a-zA-Z][a-zA-Z0-9-]*$/;
// Permit the common ASCII punctuation in autonomous custom element names.
// Keep the ordinary tag fast path and reject all markup delimiters.
const CUSTOM_TAG_CHARS = /^[a-z][a-z0-9._-]*$/;

/**
 * Render a single child to its string form.
 * Strings are escaped; SafeStrings pass through; arrays render recursively.
 */
function formatChild(child, path) {
    if (child instanceof SafeString) {
        return child.str;
    }
    if (typeof child === 'string') {
        return escapeHtml(child);
    }
    if (typeof child === 'number') {
        return '' + child;
    }
    if (child === null || child === undefined || typeof child === 'boolean') {
        return '';
    }
    if (Array.isArray(child)) {
        return path ? renderList(child, value => formatChild(value, path)) : renderChildren(child);
    }
    if (isThenable(child)) {
        return Promise.resolve(child).then(path ? value => formatResolvedChild(value, path) : formatResolvedChild);
    }
    return escapeHtml(String(child));
}

function formatResolvedChild(child, path) {
    if (Array.isArray(child)) {
        const next = resolvedArrayPath(child, path);
        return renderList(child, value => formatChild(value, next));
    }
    return formatChild(child, path);
}

/**
 * Render a list of children to a string.
 * If any child is a Promise, returns a Promise of the joined string.
 * @param {Array} children
 * @returns {string|Promise<string>}
 */
export function renderChildren(children) {
    return renderList(children, formatChild);
}

function renderList(children, render) {
    let out = '';
    for (let i = 0; i < children.length; i++) {
        let part;
        try {
            part = render(children[i]);
        } catch (error) {
            observeDiscardedPromises(children, i + 1);
            throw error;
        }
        if (typeof part !== 'string') {
            return joinAsync(children, i, part, render).then(rest => out + rest);
        }
        out += part;
    }
    return out;
}

// Only components and plugins require a flat list before rendering.
// Ordinary elements can walk nested arrays directly in renderChildren.
function flattenChildren(children) {
    for (let i = 0; i < children.length; i++) {
        if (Array.isArray(children[i])) return children.flat(Infinity);
    }
    return children;
}

// The HTML parser discards the first LF immediately after these start tags.
// Do not inspect or flatten ordinary rendered content to find a line break.
function preserveLeadingLF(content) {
    const first = content.charCodeAt(0);
    return first === 10 || first === 13 ? '\n' + content : content;
}

// These element contents cannot reliably host a live HTML div swap target.
// The renderer does not track HTML insertion modes or foreign namespaces.
const UNSAFE_BOUNDARY_CONTENT = new Set([
    'select', 'option', 'optgroup', 'textarea', 'title', 'script', 'style',
    'template', 'iframe', 'xmp', 'noembed', 'noframes', 'noscript', 'plaintext'
]);
const BOUNDARY_MARKER = /<div data-lume-boundary="[0-9]+" style="display:contents">/;
const MIN_MARKER_LENGTH = '<div data-lume-boundary="0" style="display:contents">'.length;

function checkedElement(type, attrs, content, preformatted) {
    if (BOUNDARY_MARKER.test(content)) {
        throw new TypeError(`Suspense cannot be rendered inside <${type}> in a progressive stream; use a valid flow container or resolve the children before rendering (progressive: false)`);
    }
    return new SafeString(`<${type}${attrs}>${preformatted ? preserveLeadingLF(content) : content}</${type}>`);
}

/**
 * JSX pragma function - converts JSX to HTML strings
 *
 * @param {string|function} type - HTML tag name or component function
 * @param {object} props - Element attributes/props
 * @param {...any} children - Child elements
 * @returns {SafeString|Promise<SafeString>} HTML string wrapped in SafeString
 */
export function h(type, props, ...children) {
    let pluginChildren;
    try {
        // Classic JSX can supply children through a spread. Nested JSX
        // takes precedence, even when the positional child is undefined.
        if (props && Object.hasOwn(props, 'children')) {
            const { children: supplied, ...attrs } = props;
            props = attrs;
            if (!children.length) children = [supplied];
            else observeDiscardedPromises(supplied);
        }

        // If type is a function (component), call it.
        // Components get the filtered-children contract (no null/boolean holes);
        // plain elements skip the filter - formatChild renders those as ''.
        if (typeof type === 'function') {
            const filtered = flattenChildren(children).filter(c =>
                c !== null && c !== undefined && c !== false && c !== true
            );
            return type({ ...props, children: filtered });
        }

        if (typeof type === 'string') {
            // Element plugins may replace tag, props or children
            if (registeredPlugins.length) {
                const flattened = flattenChildren(children);
                // Preserve child collections only on the plugin path so a
                // later synchronous failure can observe discarded promises.
                pluginChildren = [children, flattened];
                const result = applyElementPlugins(type, props, flattened, pluginChildren);
                type = result.tag;
                props = result.props;
                children = result.children;
            }

            if (typeof type !== 'string' || (!VALID_TAG_NAME.test(type) && !(CUSTOM_TAG_CHARS.test(type) && type.includes('-')))) {
                throw new Error(`Invalid tag name: ${JSON.stringify(type)}`);
            }

            // Handle dangerouslySetInnerHTML (formatAttributes ignores the key)
            let innerHTML = null;
            if (props && props.dangerouslySetInnerHTML && props.dangerouslySetInnerHTML.__html) {
                innerHTML = props.dangerouslySetInnerHTML.__html;
            }

            const attrs = formatAttributes(props);

            // Handle self-closing (void) tags - children are not allowed
            if (isSelfClosing(type)) {
                if (children.length) observeDiscardedPromises(children);
                return new SafeString(`<${type}${attrs} />`);
            }

            if (innerHTML !== null) {
                observeDiscardedPromises(children);
                return new SafeString(`<${type}${attrs}>${innerHTML}</${type}>`);
            }

            const content = renderChildren(children);
            const length = type.length;
            const preformatted = (length === 3 || length === 7 || length === 8) &&
                /^(?:textarea|pre|listing)$/i.test(type);
            // Fail before emitting a shell rather than send a swap with no
            // reliable live target. Only normal children composed during this
            // progressive registration window are checked. Skip strings too
            // short for even one marker and avoid normalizing common tags.
            const asynchronous = typeof content !== 'string';
            if ((asynchronous || content.length >= MIN_MARKER_LENGTH) &&
                (length === 3 || (length >= 5 && length <= 9)) && activeBoundaries?.length &&
                UNSAFE_BOUNDARY_CONTENT.has(type.toLowerCase())) {
                if (asynchronous) {
                    return content.then(c => checkedElement(type, attrs, c, preformatted));
                }
                return checkedElement(type, attrs, content, preformatted);
            }
            if (asynchronous) {
                return content.then(c => new SafeString(`<${type}${attrs}>${preformatted ? preserveLeadingLF(c) : c}</${type}>`));
            }
            return new SafeString(`<${type}${attrs}>${preformatted ? preserveLeadingLF(content) : content}</${type}>`);
        }

        observeDiscardedPromises(children);
        return new SafeString('');
    } catch (error) {
        // Preserve a synchronous renderer error, but observe eager input
        // children the renderer cannot use after that error.
        observeDiscardedPromises(pluginChildren ? [children, pluginChildren] : children);
        throw error;
    }
}

/**
 * Fragment component - renders children without wrapper
 * @returns {SafeString|Promise<SafeString>}
 */
export function Fragment({ children } = {}) {
    const content = renderChildren(Array.isArray(children) ? children : [children]);
    if (content instanceof Promise) {
        return content.then(c => new SafeString(c));
    }
    return new SafeString(content);
}
