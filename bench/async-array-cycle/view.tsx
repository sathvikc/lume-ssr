import { h, Fragment, type Child } from 'lume-ssr';

// A reusable, finite DAG: the same frozen array and settled promise may
// appear in several sibling branches, including after an async boundary.
export function validTree(): Child[] {
    const leaf = <b>Tea & {'<coffee>'}</b>;
    const shared: Child[] = [leaf, [leaf]];
    Object.freeze(shared);
    const pending = Promise.resolve(shared);
    let deep: Child = leaf;
    for (let i = 0; i < 128; i++) deep = [deep];
    return [shared, pending, [pending, shared], deep];
}

// An accidental containing-list return instead of the intended row.
// The native promise itself is legal: it resolves to an array, not itself.
export function badTree(late: Promise<string>, gate: Promise<void> = Promise.resolve()): Child[] {
    const rows: Child[] = [];
    rows.push(gate.then(() => rows), late);
    return rows;
}
