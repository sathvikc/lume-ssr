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

// Buffer when HTTP status depends on every row succeeding.
export async function bufferedReport(openRows, { signal } = {}) {
    const rows = [];
    const work = signal ?? new AbortController().signal;
    work.throwIfAborted();
    for await (const row of openRows(work)) {
        work.throwIfAborted();
        rows.push(Row(row));
    }
    work.throwIfAborted();
    return shell + await renderToString(rows) + tail;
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

    function reportCleanup(error) {
        console.error('Report cursor cleanup failed:', error);
    }

    function stop(reason) {
        if (stopped) return cleanup;
        stopped = true;
        signal?.removeEventListener('abort', abort);
        const cursor = iterator;
        iterator = undefined;
        output = undefined;
        work.abort(reason); // Producer must cooperate with this signal.
        cleanup = Promise.resolve().then(() => cursor?.return?.());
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
                    const cursor = openRows(work.signal)[Symbol.asyncIterator]();
                    // Acquisition may synchronously trigger caller cancellation.
                    if (stopped) {
                        try { await cursor.return?.(); } catch (error) { reportCleanup(error); }
                        return;
                    }
                    iterator = cursor;
                }
                const item = await iterator.next();
                if (stopped) return;
                if (item.done) {
                    // The producer has completed normally and owns its finally.
                    iterator = undefined;
                    stopped = true;
                    output = undefined;
                    signal?.removeEventListener('abort', abort);
                    controller.enqueue(encoder.encode(tail));
                    controller.close();
                    return;
                }
                const html = await renderToString(Row, item.value);
                if (!stopped) controller.enqueue(encoder.encode(html));
            } catch (error) {
                fail(error);
            }
        },
        cancel: stop
    }, { highWaterMark: 0 });
}
