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
 * Render ordered fragments from an async iterator, one per Web Stream pull.
 * The factory opens on demand and receives a cooperative AbortSignal.
 * Strings are escaped as children; use raw() for trusted markup.
 * @returns {ReadableStream<Uint8Array>}
 */
export function renderSequence(open, { signal } = {}) {
    if (typeof open !== 'function') throw new TypeError('renderSequence requires an iterator factory');
    const work = new AbortController();
    const encoder = new TextEncoder();
    let controller, iterator, next, stopped = false, cleanup;
    let leadingSurrogate = '';

    function stop(reason) {
        if (stopped) return cleanup;
        stopped = true;
        signal?.removeEventListener('abort', abort);
        controller = null;
        open = null;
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

    return new ReadableStream({
        start(output) {
            controller = output;
            if (signal?.aborted) abort();
            else signal?.addEventListener('abort', abort, { once: true });
        },
        async pull(output) {
            if (stopped) return;
            try {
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
                        throw new TypeError('renderSequence factory must return an async iterator');
                    }
                }
                if (stopped) return;
                const step = evaluate(null, () => Reflect.apply(next, iterator, []));
                let result;
                try { result = await step; }
                catch (error) { discardValue(step); throw error; }
                if (stopped) { discardValue(result); return; }
                if (result == null || (typeof result !== 'object' && typeof result !== 'function')) {
                    throw new TypeError('Async iterator next() must return an iterator result');
                }
                let done;
                try { done = result.done; }
                catch (error) { discardValue(result); throw error; }
                if (stopped) { discardValue(result); return; }
                if (done) {
                    discardValue(result);
                    if (stopped) return;
                    iterator = next = null;
                    stopped = true;
                    controller = null;
                    signal?.removeEventListener('abort', abort);
                    // Flush an unmatched leading surrogate at successful EOF.
                    // TextEncoder emits U+FFFD, as for the joined string.
                    if (leadingSurrogate) output.enqueue(encoder.encode(leadingSurrogate));
                    leadingSurrogate = '';
                    output.close();
                    return;
                }
                const value = result.value;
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
            } catch (error) {
                fail(error);
            }
        },
        cancel: stop
    }, { highWaterMark: 0 });
}
