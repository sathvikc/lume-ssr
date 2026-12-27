import { activeBoundaries, evaluate } from './registration.js';
import { SafeString, escapeHtml, formatAttributes } from './utils.js';
import { isThenable, joinAsync, observeDiscardedPromises, resolvedArrayPath } from './async.js';

/**
 * Render a component or already serialized HTML. Use h or Fragment for text.
 * @param {function|string|SafeString|Promise|Array} component
 * @param {object} [props]
 * @returns {string|Promise<string>}
 */
export function renderToString(component, props = {}) {
    if (component instanceof SafeString) return component.toString();
    return renderRoot(component, props);
}

function renderResolvedRoot(component, path) {
    return renderRoot(component, undefined, Array.isArray(component) ? resolvedArrayPath(component, path) : path);
}

function renderRoot(component, props = {}, path) {
    if (component instanceof SafeString) {
        return component.toString();
    }
    // A buffered render called inside a streaming component owns no markers.
    if (activeBoundaries !== null) {
        return evaluate(null, renderRoot, component, props, path);
    }
    if (typeof component === 'function') {
        return renderRoot(component(props), undefined, path);
    }
    if (isThenable(component)) {
        return Promise.resolve(component).then(path ? value => renderResolvedRoot(value, path) : renderResolvedRoot);
    }
    if (Array.isArray(component)) {
        return renderArray(component, path ? item => renderRoot(item, undefined, path) : renderToString);
    }
    return String(component);
}

/**
 * Join trusted HTML results in input order. Empty lists return '' immediately.
 * @param {Array} items
 * @param {function} renderFn
 * @returns {string|Promise<string>}
 */
export function renderArray(items, renderFn) {
    if (!Array.isArray(items)) {
        return '';
    }
    try {
        let out = '';
        for (let i = 0, length = items.length; i < length; i++) {
            if (!(i in items)) continue;
            const result = renderFn(items[i]);
            if (isThenable(result)) {
                return joinAsync(items, i, result, renderFn).then(rest => out + rest);
            }
            out += String(result);
        }
        return out;
    } catch (error) {
        // Direct callers and root arrays share the same failure cleanup.
        // Observe native promises already supplied in the list, not new work.
        observeDiscardedPromises(items);
        throw error;
    }
}

/**
 * Serialize state into a JSON script tag. Read its textContent with JSON.parse.
 * @param {any} state - JSON-serializable state
 * @param {object} [options]
 * @param {string} [options.id='__lume_state__']
 * @returns {SafeString}
 */
export function serializeState(state, { id = '__lume_state__' } = {}) {
    const serialized = JSON.stringify(state === undefined ? null : state);
    if (serialized === undefined) {
        throw new TypeError('serializeState requires a JSON-serializable value');
    }
    const json = serialized
        .replace(/</g, '\\u003c')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
    return new SafeString(`<script type="application/json" id="${escapeHtml(String(id))}">${json}</script>`);
}

/**
 * Create a document from trusted HTML slots and escaped root/body attributes.
 * @param {object} [options]
 * @param {string|SafeString|Promise|Array} [options.head]
 * @param {string|SafeString|Promise|Array} [options.body]
 * @param {string|SafeString|Promise|Array} [options.scripts]
 * @param {string} [options.lang='en']
 * @param {string|false} [options.viewport] - Viewport content; false omits the generated tag
 * @param {object} [options.htmlAttrs] - Other document-element attributes; lang is set separately
 * @param {object} [options.bodyAttrs] - Body element attributes
 * @returns {string|Promise<string>}
 */
export function renderDocument({ head = '', body = '', scripts = '', lang = 'en', htmlAttrs, bodyAttrs, viewport } = {}) {
    const slots = [head, body, scripts];
    const parts = [];
    try {
        for (const slot of slots) parts.push(renderToString(slot));
        if (parts.some(isThenable)) {
            return Promise.all(parts).then(resolved => documentHtml(lang, resolved, htmlAttrs, bodyAttrs, viewport));
        }
        return documentHtml(lang, parts, htmlAttrs, bodyAttrs, viewport);
    } catch (error) {
        // A later slot can fail synchronously after an earlier one started.
        observeDiscardedPromises(parts);
        observeDiscardedPromises(slots);
        throw error;
    }
}

function documentHtml(lang, [head, body, scripts], htmlAttrs, bodyAttrs, viewport) {
    // Keep a single lang attribute, including mixed-case names.
    const otherAttrs = Object.create(null);
    if (htmlAttrs && typeof htmlAttrs === 'object') {
        for (const key of Object.keys(htmlAttrs)) {
            if (key.toLowerCase() !== 'lang') otherAttrs[key] = htmlAttrs[key];
        }
    }
    const viewportTag = viewport === undefined ? '\n    <meta name="viewport" content="width=device-width, initial-scale=1.0">' : viewport === false ? '' : `
    <meta name="viewport" content="${escapeHtml(String(viewport))}">`;
    return `<!DOCTYPE html>
<html lang="${escapeHtml(String(lang))}"${formatAttributes(otherAttrs)}>
  <head>
    <meta charset="UTF-8">${viewportTag}
    ${head}
  </head>
  <body${formatAttributes(bodyAttrs)}>
    ${body}
    ${scripts}
  </body>
</html>`;
}
