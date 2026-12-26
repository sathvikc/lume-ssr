// Application code only. All four routes share data, shell, footer, metadata
// and the HTTP transport. The legacy wrapper retains direct cursor ownership.
export function legacy(api, openRows, Row, shell, footer, signal, headers) {
    const stream = api.renderSequence(work => {
        let cursor, started = false, exhausted = false;
        return {
            async next() {
                if (!started) {
                    started = true;
                    return { done: false, value: api.raw(shell) };
                }
                if (exhausted) return { done: true };
                cursor ??= openRows(work);
                const item = await cursor.next();
                work.throwIfAborted();
                if (item.done) {
                    exhausted = true;
                    return { done: false, value: api.raw(footer) };
                }
                return { done: false, value: Row(item.value) };
            },
            async return() {
                if (cursor && !exhausted) await cursor.return?.();
                return { done: true };
            }
        };
    }, { signal });
    return new Response(stream, { status: 202, headers: {
        'content-type': 'text/html; charset=utf-8', ...headers
    } });
}

export function composed(api, openRows, Row, shell, footer, signal, headers) {
    return api.sequenceResponse(openRows, {
        before: () => api.raw(shell),
        render: Row,
        after: () => api.raw(footer),
        signal, status: 202, headers
    });
}

// An ordinary generator is useful for cooperative, naturally self-cleaning
// sources. Explicit return in finally also covers failures of custom next().
async function* rows(openRows, Row, signal) {
    const cursor = openRows(signal);
    let exhausted = false;
    try {
        while (true) {
            signal.throwIfAborted();
            const item = await cursor.next();
            signal.throwIfAborted();
            if (item.done) { exhausted = true; break; }
            yield Row(item.value);
        }
    } finally {
        if (!exhausted) await cursor.return?.();
    }
}

export function native(api, openRows, Row, shell, footer, signal, headers) {
    async function* fragments() {
        yield shell;
        for await (const row of rows(openRows, Row, signal)) yield await api.renderToString(row);
        yield footer;
    }
    return new Response(ReadableStream.from(fragments()).pipeThrough(new TextEncoderStream()), {
        status: 202, headers: { 'content-type': 'text/html; charset=utf-8', ...headers }
    });
}

export function jar(api, openRows, Row, shell, footer, signal, headers) {
    return new Response(api.jsxToStream([api.html(shell), rows(openRows, Row, signal), api.html(footer)])
        .pipeThrough(new TextEncoderStream()), {
        status: 202, headers: { 'content-type': 'text/html; charset=utf-8', ...headers }
    });
}
