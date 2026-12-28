import { validateHtmlResponse, responseWithBody } from './response.js';
import { renderChildren } from './jsx.js';
import { observeDiscardedPromises } from './async.js';
import { evaluate } from './registration.js';

// Iterator results can carry already-started promises even when their value
// is discarded. Do not invoke an unused value getter during cleanup.
function discardValue(result) {
    if (result == null || (typeof result !== 'object' && typeof result !== 'function')) return;
    try {
        const value = Object.getOwnPropertyDescriptor(result, 'value');
        if (value && 'value' in value) observeDiscardedPromises(value.value);
    } catch { /* cleanup must not replace the result or primary error */ }
}

function reportCleanup(error) {
    try { console.error('[lume-ssr] Sequence iterator cleanup failed:', error); } catch { /* preserve primary failure */ }
}

/**
 * Render ordered fragments from an iterator, one per Web Stream pull.
 * The factory opens on demand and receives a cooperative AbortSignal.
 * Strings are escaped as children; use raw() for trusted markup.
 * @returns {ReadableStream<Uint8Array>}
 */
export function renderSequence(open, { signal, before, render, after } = {}) {
    if (typeof open !== 'function') throw new TypeError('renderSequence requires an iterator factory');
    for (const callback of [before, render, after]) {
        if (callback !== undefined && typeof callback !== 'function') {
            throw new TypeError('Sequence before, render and after must be functions');
        }
    }
    const work = new AbortController();
    const encoder = new TextEncoder();
    let controller, iterator, next, stopped = false, cleanup;
    let leadingSurrogate = '';

    function stop(reason) {
        if (stopped) return cleanup;
        stopped = true;
        signal?.removeEventListener('abort', abort);
        controller = null;
        open = before = render = after = null;
        leadingSurrogate = '';
        // A caller can cancel/abort synchronously during iterator acquisition.
        // Defer lookup so return() sees the iterator when acquisition finishes.
        cleanup = Promise.resolve().then(async () => {
            const cursor = iterator;
            iterator = next = null;
            const result = cursor?.return?.();
            try { discardValue(await result); }
            catch (error) { discardValue(result); throw error; }
        });
        work.abort(reason);
        return cleanup;
    }

    function fail(reason) {
        if (stopped) return;
        controller.error(reason);
        stop(reason).catch(reportCleanup);
    }

    function abort() { fail(signal.reason); }

    function finish(output) {
        stopped = true;
        controller = null;
        signal?.removeEventListener('abort', abort);
        // Flush an unmatched leading surrogate at successful EOF.
        if (leadingSurrogate) output.enqueue(encoder.encode(leadingSurrogate));
        leadingSurrogate = '';
        output.close();
    }

    return new ReadableStream({
        start(output) {
            controller = output;
            if (signal?.aborted) abort();
            else signal?.addEventListener('abort', abort, { once: true });
        },
        async pull(output) {
            if (stopped) return;
            try {
                let value, finished = false;
                if (before) {
                    const shell = before;
                    before = null;
                    value = evaluate(null, shell, work.signal);
                } else {
                    if (!iterator) {
                        const factory = open;
                        open = null;
                        iterator = evaluate(null, factory, work.signal);
                        // Invalid async factories may already have rejected.
                        if (stopped) {
                            observeDiscardedPromises(iterator);
                            return;
                        }
                        try { next = iterator?.next; }
                        catch (error) { observeDiscardedPromises(iterator); throw error; }
                        if (typeof next !== 'function') {
                            observeDiscardedPromises(iterator);
                            throw new TypeError('renderSequence factory must return an iterator');
                        }
                    }
                    if (stopped) return;
                    const step = evaluate(null, () => Reflect.apply(next, iterator, []));
                    let result;
                    try { result = await step; }
                    catch (error) { discardValue(step); throw error; }
                    if (stopped) { discardValue(result); return; }
                    if (result == null || (typeof result !== 'object' && typeof result !== 'function')) {
                        throw new TypeError('Iterator next() must return an iterator result');
                    }
                    let done;
                    try { done = result.done; }
                    catch (error) { discardValue(result); throw error; }
                    if (stopped) { discardValue(result); return; }
                    if (done) {
                        discardValue(result);
                        if (stopped) return;
                        iterator = next = render = null;
                        finished = true;
                        if (after) {
                            const footer = after;
                            after = null;
                            value = evaluate(null, footer, work.signal);
                        } else {
                            finish(output);
                            return;
                        }
                    } else {
                        value = result.value;
                        if (stopped) { observeDiscardedPromises(value); return; }
                        if (render) {
                            const input = value;
                            try { value = evaluate(null, render, input, work.signal); }
                            catch (error) { observeDiscardedPromises(input); throw error; }
                            if (stopped) {
                                // The mapper replaced its input while cancelling this pull.
                                // Observe both discarded values once, including shared promises.
                                observeDiscardedPromises([input, value]);
                                return;
                            }
                        }
                    }
                }
                if (stopped) { observeDiscardedPromises(value); return; }
                let html = await evaluate(null, renderChildren, [value]);
                if (stopped) return;
                // UTF-8 is a continuous byte stream. Preserve a possible
                // surrogate pair split across adjacent serialized fragments
                // without pulling ahead, even across empty fragments.
                if (leadingSurrogate) {
                    html = leadingSurrogate + html;
                    leadingSurrogate = '';
                }
                const last = html.charCodeAt(html.length - 1);
                if (last >= 0xd800 && last <= 0xdbff) {
                    leadingSurrogate = html.slice(-1);
                    html = html.slice(0, -1);
                }
                output.enqueue(encoder.encode(html));
                if (finished) finish(output);
            } catch (error) {
                fail(error);
            }
        },
        cancel: stop
    }, { highWaterMark: 0 });
}

/** Render an ordered sequence as a native HTML Response. Applications own status
 * decisions, request methods, CSP and any transport-level error handling. */
export function sequenceResponse(open, init = {}) {
    const { signal, before, render, after, ...responseInit } = init;
    const validated = validateHtmlResponse(responseInit, 'sequenceResponse');
    const body = renderSequence(open, { signal, before, render, after });
    return responseWithBody(body, validated);
}
