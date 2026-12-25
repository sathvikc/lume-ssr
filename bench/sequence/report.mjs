// A simpler adopter when the row source is a cooperative async generator.
// Keep the low-level custom-cursor recipe for callers needing its direct
// return() lifecycle and immediate close upon the tail.
export function sequenceReport({ renderSequence, raw }, { shell, tail, Row }, openRows, signal) {
    return renderSequence(async function* (work) {
        yield raw(shell);
        for await (const row of openRows(work)) yield Row(row);
        yield raw(tail);
    }, { signal });
}
