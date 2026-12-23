import { h, renderToString } from 'lume-ssr';

// Fixed document boundaries; the middle contains only complete escaped rows.
export const shell = '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Inventory report</title></head><body><main><h1>Inventory report</h1>' +
    '<p>Rows arrive in order. Wait for the completion note before treating this report as complete.</p>' +
    '<table><caption>Workshop supplies</caption><thead><tr><th scope="col">ID</th>' +
    '<th scope="col">Supply</th><th scope="col">Available</th></tr></thead><tbody>';
export const tail = '</tbody></table><p id="report-complete">Report complete.</p></main></body></html>';

export function Row({ id, name, available }) {
    return h('tr', { 'data-row': id },
        h('th', { scope: 'row' }, id), h('td', null, name), h('td', null, available));
}

function reportCleanup(error) {
    // A secondary cleanup/logging failure must not replace the report error.
    try { console.error('Report cursor cleanup failed:', error); } catch { /* preserve primary failure */ }
}

// Buffer when HTTP status depends on every row succeeding.
export async function bufferedReport(openRows, { signal } = {}) {
    const rows = [];
    const work = signal ?? new AbortController().signal;
    let cursor;
    let exhausted = false;
    work.throwIfAborted();
    try {
        cursor = openRows(work)[Symbol.asyncIterator]();
        while (true) {
            work.throwIfAborted();
            const item = await cursor.next();
            if (item.done) {
                exhausted = true;
                break;
            }
            work.throwIfAborted();
            rows.push(Row(item.value));
        }
        work.throwIfAborted();
        const html = await renderToString(rows);
        work.throwIfAborted();
        return shell + html + tail;
    } catch (error) {
        // Async iteration does not call return() when a custom next() fails.
        // Close an acquired, unfinished cursor explicitly and preserve the
        // original error even if cleanup fails.
        if (!exhausted) {
            try { await cursor?.return?.(); } catch (failure) { reportCleanup(failure); }
        }
        throw error;
    }
}

// Application-owned cursor lifetime, not a new library API.
// Exactly one shell, row or closing chunk per pull.
export function orderedReport(openRows, { signal } = {}) {
    const work = new AbortController();
    const encoder = new TextEncoder();
    let output;
    let iterator;
    let shellSent = false;
    let stopped = false;
    let cleanup;

    function stop(reason) {
        if (stopped) return cleanup;
        stopped = true;
        signal?.removeEventListener('abort', abort);
        output = undefined;
        // Defer cursor lookup until synchronous acquisition has completed. A
        // factory can cancel the reader before returning its cursor; the
        // original cancellation promise must still wait for that return().
        cleanup = Promise.resolve().then(() => {
            const cursor = iterator;
            iterator = undefined;
            return cursor?.return?.();
        });
        work.abort(reason); // Producer must cooperate with this signal.
        return cleanup;
    }

    function fail(error) {
        if (stopped) return;
        // Reader error does not have to await arbitrary cursor cleanup.
        output.error(error);
        stop(error).catch(reportCleanup);
    }

    function abort() {
        fail(signal.reason);
    }

    return new ReadableStream({
        start(controller) {
            output = controller;
            if (signal?.aborted) abort();
            else signal?.addEventListener('abort', abort, { once: true });
        },
        async pull(controller) {
            if (stopped) return;
            try {
                if (!shellSent) {
                    shellSent = true;
                    controller.enqueue(encoder.encode(shell));
                    return;
                }
                if (!iterator) {
                    iterator = openRows(work.signal)[Symbol.asyncIterator]();
                    // stop() will release an iterator acquired during cancellation.
                    if (stopped) return;
                }
                const item = await iterator.next();
                if (stopped) return;
                const done = item.done;
                if (stopped) return;
                if (done) {
                    // The producer has completed normally and owns its finally.
                    iterator = undefined;
                    stopped = true;
                    output = undefined;
                    signal?.removeEventListener('abort', abort);
                    controller.enqueue(encoder.encode(tail));
                    controller.close();
                    return;
                }
                const row = item.value;
                if (stopped) return;
                const html = await renderToString(Row, row);
                if (!stopped) controller.enqueue(encoder.encode(html));
            } catch (error) {
                fail(error);
            }
        },
        cancel: stop
    }, { highWaterMark: 0 });
}
