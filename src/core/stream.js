import { observeUnused } from './async.js';
import { SafeString } from './utils.js';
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
 *   Without it, a failed boundary keeps its fallback and the error is logged.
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
        observeUnused(fallback);
        return new SafeString(content);
    }

    // Outside a streaming render: behave like a plain async pass-through
    if (activeBoundaries === null) {
        observeUnused(fallback);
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
    `<script>window.$lume=window.$lume||function(i){` +
    `var t=document.querySelector('template[data-lume-chunk="'+i+'"]'),` +
    `p=document.querySelector('[data-lume-boundary="'+i+'"]');` +
    `if(t&&p){p.replaceWith(t.content);t.remove();}};</script>`;

/**
 * Render a component into a web-standard Response with text/html headers.
 * One line on any web-standard server (Workers, Deno, Bun, Hono, ...):
 *
 *   export default { fetch: (req) => htmlResponse(() => <Page url={req.url} />) };
 *
 * Streams Suspense boundaries automatically; sync trees arrive as one chunk.
 *
 * @param {function|any} component - Component function (or pre-rendered element)
 * @param {object} [init] - ResponseInit, plus optional `props` and `signal`
 * @returns {Response}
 */
export function htmlResponse(component, init = {}) {
    const { props, signal, ...responseInit } = init;
    const headers = new Headers(responseInit.headers);
    if (!headers.has('content-type')) {
        headers.set('content-type', 'text/html; charset=utf-8');
    }
    const body = renderToStream(component, props, { signal });
    try {
        return new Response(body, { ...responseInit, headers });
    } catch (error) {
        // Invalid status, etc. No consumer will ever take ownership.
        body.cancel().catch(() => {});
        throw error;
    }
}

/**
 * Render a component to a web-standard ReadableStream of UTF-8 bytes.
 * Works with `new Response(stream)` (Workers, Deno, Bun) and
 * `Readable.fromWeb(stream)` (Node).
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
 * @param {{signal?: AbortSignal}} [options] - Abort the output with signal.reason
 * @returns {ReadableStream<Uint8Array>}
 */
export function renderToStream(component, props = {}, { signal } = {}) {
    if (signal?.aborted) {
        observeUnused(component);
        return new ReadableStream({ start(controller) { controller.error(signal.reason); } });
    }
    const boundaries = [];
    const root = typeof component === 'function' ? evaluate(boundaries, component, props) : component;
    return streamOutput(root, boundaries, signal);
}

// A never-settling application promise must not retain the source after
// cancellation. Its callbacks close over only a detachable subscription.
function subscribe(promise, subscription) {
    promise.then(
        result => subscription.ready?.(result),
        error => subscription.fail?.(error)
    );
}

function streamOutput(root, boundaries, signal) {
    const encoder = new TextEncoder();
    const shell = {};
    const pending = new Set();
    const ready = new Map();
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
        const stack = [];
        for (const match of html.matchAll(/<div data-lume-boundary="([0-9]+)" style="display:contents">/g)) {
            const id = Number(match[1]);
            const item = boundaries[id];
            if (!item) continue;
            boundaries[id] = null;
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
                    html = renderChildren([onError(result.error)]);
                    if (html instanceof Promise) {
                        // Don't block ready siblings behind an async replacement.
                        if (controller) watch(item, html.then(success));
                        else observeUnused(html);
                        continue;
                    }
                    if (!controller) return; // A handler can abort synchronously.
                }
                if (item !== shell) discard(item.children);
                activate(html, item);
                demand = false;
                controller.enqueue(encoder.encode(item === shell
                    ? html + (pending.size ? SWAP_SCRIPT : '')
                    : `<template data-lume-chunk="${id}">${html}</template><script>$lume(${id})</script>`));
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
