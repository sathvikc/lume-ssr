// Application-owned, finite list of IDs. The renderer does not run this scheduler.
export async function* orderedWindow(ids, load, signal, limit = 3) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('Invalid window limit');
    signal.throwIfAborted();
    const work = new AbortController();
    const abort = () => work.abort(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    let next = 0;
    const pending = [];

    try {
        while (next < ids.length || pending.length) {
            work.signal.throwIfAborted();
            while (pending.length < limit && next < ids.length) {
                const id = ids[next++];
                // Observe every task immediately, even if an earlier row is slow.
                const result = Promise.resolve().then(() => {
                    work.signal.throwIfAborted();
                    return load(id, work.signal);
                }).then(value => ({ ok: true, value }), error => ({ ok: false, error }));
                pending.push(result);
            }
            const result = await pending[0];
            work.signal.throwIfAborted();
            pending.shift();
            if (!result.ok) throw result.error;
            yield result.value;
            // No refill until the consumer asks for another result.
        }
    } finally {
        signal.removeEventListener('abort', abort);
        if (pending.length) {
            work.abort();
            // Do not discard in-flight promises or release shared resources early.
            await Promise.all(pending);
        }
    }
}
