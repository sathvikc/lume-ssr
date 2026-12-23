// Only the synchronous call stack can register Suspense. Never retain props,
// signals or a controller here, or keep a registration open across an await.
export let activeBoundaries = null;

export function evaluate(boundaries, component, props) {
    const previous = activeBoundaries;
    activeBoundaries = boundaries;
    try {
        return component(props);
    } finally {
        activeBoundaries = previous;
    }
}
