// A finite, cooperative synthetic cursor. No database or user data.
function pause(ms, signal) {
    signal.throwIfAborted();
    if (!ms) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const remove = () => signal.removeEventListener('abort', abort);
        const timer = setTimeout(() => { remove(); resolve(); }, ms);
        function abort() {
            clearTimeout(timer);
            remove();
            reject(signal.reason);
        }
        signal.addEventListener('abort', abort, { once: true });
    });
}

export function itemAt(id) {
    return {
        id,
        name: id === 2 ? '<img src=x onerror=alert(1)> & "sample" café' : 'Part <' + id + '> & café',
        available: id % 17
    };
}

export function createCursor({ count, delay = 0, failAt = 0 }) {
    const stats = { opened: 0, requested: 0, yielded: 0, released: 0, aborted: 0 };
    function openRows(signal = new AbortController().signal) {
        ++stats.opened;
        return (async function* () {
            try {
                for (let id = 1; id <= count; ++id) {
                    ++stats.requested;
                    await pause(delay, signal);
                    signal.throwIfAborted();
                    if (id === failAt) throw new Error('Synthetic cursor failure');
                    ++stats.yielded;
                    yield itemAt(id);
                }
            } finally {
                ++stats.released;
                if (signal.aborted) ++stats.aborted;
            }
        })();
    }
    return { openRows, stats };
}
