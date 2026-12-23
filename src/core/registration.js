// Only the synchronous call stack can register Suspense. Never retain props,
// signals or a controller here, or keep a registration open across an await.
export let activeBoundaries = null;

export function evaluate(boundaries, fn, ...args) {
    const previous = activeBoundaries;
    activeBoundaries = boundaries;
    try {
        return fn(...args);
    } finally {
        activeBoundaries = previous;
    }
}
