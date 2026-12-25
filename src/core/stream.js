import { observeDiscardedPromises } from './async.js';
import { escapeHtml, SafeString } from './utils.js';
import { renderChildren } from './jsx.js';
import { renderToString } from './render.js';
import { activeBoundaries, evaluate } from './registration.js';

/**
 * Suspense - streams a fallback immediately and swaps in async content when
 * it resolves (out-of-order streaming).
 *
 * - Inside renderToStream: renders the fallback with a boundary marker; the
 *   resolved content is streamed later as a <template> + swap script.
 * - Inside renderToString (or with fully sync children): transparent - the
 *   content renders in place.
 * - `onError(err)` may return replacement markup for a failed boundary.
 *   Registered progressive recovery is demand-gated; without recovery, keep
 *   the fallback and log. Unregistered recovery follows the eager application
 *   promise, which can continue after cancellation; without it, reject.
 *
 * @param {object} props
 * @param {any} [props.fallback=''] - Markup shown until content resolves (must be sync)
 * @param {any} [props.children]
 * @param {(err: any) => any} [props.onError]
 */
export function Suspense({ fallback = '', children = [], onError } = {}) {
    const list = Array.isArray(children) ? children : [children];
    const content = renderChildren(list);

    // Fully synchronous content needs no boundary
    if (!(content instanceof Promise)) {
        observeDiscardedPromises(fallback);
        return new SafeString(content);
    }

    // Outside a streaming render: behave like a plain async pass-through
    if (activeBoundaries === null) {
        observeDiscardedPromises(fallback);
        return content.then(
            c => new SafeString(c),
            err => {
                if (!onError) throw err;
                return Promise.resolve(renderChildren([onError(err)])).then(c => new SafeString(c));
            }
        );
    }

    // Observe failure now, even if the shell is still waiting or throws.
    // Defer the user's error handler until the shell has been sent.
    const result = content.then(success, failure);
    const fallbackHtml = renderChildren([fallback]);
    if (fallbackHtml instanceof Promise) {
        // Invalid work cannot be sent. The synchronous contract error wins.
        fallbackHtml.catch(() => {});
        throw new Error('Suspense fallback must be synchronous');
    }

    const id = activeBoundaries.length;
    activeBoundaries.push({ id, result, onError, fallbackLength: fallbackHtml.length });
    return new SafeString(
        `<div data-lume-boundary="${id}" style="display:contents">${fallbackHtml}</div>`
    );
}

// Module-level handlers avoid retaining the render scope (including onError
// and signal) through an application promise that may never settle.
function success(html) {
    return { html };
}

function failure(error) {
    return { error };
}

const SWAP_SCRIPT =
    `window.$lume=window.$lume||function(i){` +
    `var s=document.currentScript,t=s&&s.previousElementSibling,` +
    `p=document.querySelectorAll('div[data-lume-boundary="'+i+'"]');` +
    `if(t&&t.matches('template[data-lume-chunk="'+i+'"]')){` +
    `if(p.length===1)p[0].replaceWith(t.content);t.remove();}};`;

/**
 * Render a component into a web-standard Response with text/html headers.
 * Use with a Fetch-compatible handler (tested on Node, Deno and Bun;
 * managed edge runtimes not tested):
 *
 *   export default { fetch: (req) => htmlResponse(() => <Page url={req.url} />) };
 *
 * Streams Suspense boundaries by default; set progressive: false to render
 * fully resolved markup in one chunk without renderer-generated scripts.
 *
 * @param {function|any} component - Component function (or pre-rendered element)
 * @param {object} [init] - ResponseInit plus `props`, `signal`, `progressive`, `nonce`
 * @returns {Response}
 */
export function htmlResponse(component, init = {}) {
    let props, signal, progressive, nonce, validated;
    try {
        const { props: p, signal: s, progressive: g, nonce: n, ...responseInit } = init;
        props = p; signal = s; progressive = g; nonce = n;
        const headers = new Headers(responseInit.headers);
        if (!headers.has('content-type')) headers.set('content-type', 'text/html; charset=utf-8');
        // Normalize once, then enforce the Fetch status and reason-phrase
        // rules even on hosts whose native constructor is more permissive.
        validated = new Response(null, { ...responseInit, headers });
        if (validated.status < 200 || validated.status > 599) {
            throw new RangeError('htmlResponse status must be between 200 and 599');
        }
        if (/[^\x09\x20-\x7e\x80-\xff]/.test(validated.statusText)) {
            throw new TypeError('htmlResponse statusText must be a valid HTTP reason phrase');
        }
        if ([204, 205, 304].includes(validated.status)) {
            throw new TypeError('htmlResponse requires a status that permits a body; use new Response(null, init)');
        }
    } catch (error) {
        observeDiscardedPromises(component);
        throw error;
    }
    const body = renderToStream(component, props, { signal, progressive, nonce });
    try {
        return new Response(body, {
            status: validated.status, statusText: validated.statusText, headers: validated.headers
        });
    } catch (error) {
        body.cancel().catch(() => {});
        throw error;
    }
}

/**
 * Render a component to a web-standard ReadableStream of UTF-8 bytes.
 * Use with `new Response(stream)` (tested on Node, Deno and Bun) or
 * `Readable.fromWeb(stream)` (Node). Other Fetch-compatible runtimes
 * including managed edge hosts have not been verified.
 *
 * Pass a component FUNCTION (not an evaluated element) so Suspense
 * boundaries can register with this render:
 *
 *   const stream = renderToStream(() => <Page />);
 *
 * The shell (everything outside Suspense) is flushed first; each boundary's
 * content follows as it resolves.
 *
 * @param {function|any} component - Component function (or pre-rendered element)
 * @param {object} [props]
 * @param {{signal?: AbortSignal, progressive?: boolean, nonce?: string}} [options]
 *   Abort with signal.reason; disable progressive swaps or supply a CSP nonce
 *   for every renderer-generated swap script. The caller supplies CSP headers.
 * @returns {ReadableStream<Uint8Array>}
 */
export function renderToStream(component, props = {}, { signal, progressive = true, nonce } = {}) {
    if (typeof progressive !== 'boolean') {
        observeDiscardedPromises(component);
        throw new TypeError('Stream progressive option must be a boolean');
    }
    if (nonce !== undefined && typeof nonce !== 'string') {
        observeDiscardedPromises(component);
        throw new TypeError('Stream nonce must be a string');
    }
    if (signal?.aborted) return stoppedRoot(component, signal.reason);
    const boundaries = [];
    const root = typeof component === 'function'
        ? evaluate(progressive ? boundaries : null, component, props)
        : component;
    // A component can synchronously abort before returning work that has not
    // started. Do not let renderToString assimilate its unused lazy result.
    if (signal?.aborted) {
        boundaries.length = 0;
        return stoppedRoot(root, signal.reason);
    }
    const scriptOpen = nonce === undefined ? '<script>' : `<script nonce="${escapeHtml(nonce)}">`;
    return streamOutput(root, boundaries, signal, scriptOpen);
}

function stoppedRoot(root, reason) {
    observeDiscardedPromises(root);
    return new ReadableStream({ start(controller) { controller.error(reason); } });
}

// A never-settling application promise must not retain the source after
// cancellation. Its callbacks close over only a detachable subscription.
function subscribe(promise, subscription) {
    promise.then(
        result => subscription.ready?.(result),
        error => subscription.fail?.(error)
    );
}

function streamOutput(root, boundaries, signal, scriptOpen) {
    const encoder = new TextEncoder();
    const shell = {};
    const pending = new Set();
    const ready = new Map();
    let emitted;
    let controller;
    let demand = false;

    function detach(item) {
        pending.delete(item);
        ready.delete(item);
        item.subscription.ready = item.subscription.fail = null;
    }

    function stop() {
        signal?.removeEventListener('abort', abort);
        for (const item of pending) detach(item);
        boundaries.length = 0;
        emitted?.clear();
        controller = null;
    }

    function fail(error) {
        if (!controller) return;
        controller.error(error);
        stop();
    }

    function abort() {
        fail(signal.reason);
    }

    function watch(item, promise) {
        pending.add(item);
        item.subscription = {
            ready(result) {
                ready.set(item, result);
                flush();
            },
            fail
        };
        subscribe(promise, item.subscription);
    }

    // Scan emitted HTML once for our exact reserved markers. Only visible
    // boundaries count toward completion. Track direct fallback descendants
    // by string offsets so a nested chain needs one record per marker.
    function activate(html, owner) {
        if (!boundaries.length) return;
        emitted ??= new Set();
        const stack = [];
        for (const match of html.matchAll(/<div data-lume-boundary="([0-9]+)" style="display:contents">/g)) {
            const id = Number(match[1]);
            if (emitted.has(id)) {
                throw new TypeError('A Suspense boundary may be inserted only once per stream');
            }
            const item = boundaries[id];
            if (!item) continue;
            boundaries[id] = null;
            emitted.add(id);
            while (stack.length && stack.at(-1).end <= match.index) stack.pop();
            const parent = stack.at(-1) ?? owner;
            if (parent !== shell) parent.children.push(item);
            item.children = [];
            item.end = match.index + match[0].length + item.fallbackLength;
            stack.push(item);
            watch(item, item.result);
            item.result = null;
        }
    }

    // Replacement also retires any markers installed by earlier swaps
    // inside this fallback. Avoid recursion for deep fallback chains.
    function discard(children) {
        while (children.length) {
            const item = children.pop();
            detach(item);
            for (const child of item.children) children.push(child);
        }
    }

    function flush() {
        if (!controller || !demand) return;
        try {
            for (const [item, result] of ready) {
                detach(item);
                const { id, onError } = item;
                item.onError = null;
                let { html } = result;
                if (Object.hasOwn(result, 'error')) {
                    if (!onError) {
                        console.error('[lume-ssr] Suspense boundary failed; fallback left in place:', result.error);
                        continue;
                    }
                    const recovery = onError(result.error);
                    // The handler may synchronously abort or cancel this stream.
                    // Observe eager rejections, but do not render its unused result.
                    if (!controller) {
                        observeDiscardedPromises(recovery);
                        return;
                    }
                    html = renderChildren([recovery]);
                    if (html instanceof Promise) {
                        // Don't block ready siblings behind an async replacement.
                        if (controller) watch(item, html.then(success));
                        else observeDiscardedPromises(html);
                        continue;
                    }
                    if (!controller) return; // A handler can abort synchronously.
                }
                if (item !== shell) discard(item.children);
                activate(html, item);
                demand = false;
                controller.enqueue(encoder.encode(item === shell
                    ? html + (pending.size ? scriptOpen + SWAP_SCRIPT + '</script>' : '')
                    : `<template data-lume-chunk="${id}">${html}</template>${scriptOpen}$lume(${id})</script>`));
                break;
            }
            if (controller && !pending.size) {
                controller.close();
                stop();
            }
        } catch (error) {
            fail(error);
        }
    }

    return new ReadableStream({
        start(output) {
            controller = output;
            try {
                watch(shell, Promise.resolve(renderToString(root)).then(success));
                root = null;
                if (signal?.aborted) abort();
                else signal?.addEventListener('abort', abort, { once: true });
            } catch (error) {
                fail(error);
            }
        },
        pull() {
            demand = true;
            // read() can synchronously pull during another component's
            // registration window. A recovery belongs to neither window.
            evaluate(null, flush);
        },
        cancel: stop
    }, { highWaterMark: 0 });
}
