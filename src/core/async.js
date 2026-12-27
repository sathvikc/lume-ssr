import { SafeString } from './utils.js';

// Promises from other realms do not share our Promise constructor.
export function isThenable(value) {
    return value != null && typeof value.then === 'function';
}

// Only arrays revealed by asynchronous resolution need this ancestry.
// Reusing a resolved array in another sibling is valid; a repeated identity
// along the same resolution chain is not a finite, stable render tree.
export function resolvedArrayPath(array, parent) {
    for (let entry = parent; entry; entry = entry.parent) {
        if (!entry.seen.has(array)) continue;
        observeDiscardedPromises(array);
        throw new TypeError('Cyclic asynchronous render array');
    }
    // Keep identity without holding an entire resolved child array alive
    // through an application promise that may never settle.
    return { seen: new WeakSet().add(array), parent };
}

// Once the first async result appears, observe all siblings together.
// The async mapper turns subsequent synchronous throws into rejections too.
export function joinAsync(items, index, first, render) {
    // Snapshot before running callbacks, as slice() would. Keep the partial
    // list so a throwing getter cannot orphan promises returned by earlier ones.
    const rest = [];
    let i = index + 1;
    try {
        for (const length = items.length; i < length; i++) {
            if (i in items) rest.push(items[i]);
        }
    } catch (error) {
        observeDiscardedPromises([first, rest]);
        observeDiscardedPromises(items, i + 1);
        return Promise.reject(error);
    }
    return Promise.all([first, ...rest.map(async item => render(item))]).then(parts => parts.join(''));
}

// Rendering can skip inputs on failure, cancellation or unused branches.
// Observe already-started native promises without starting lazy thenables
// or invoking accessors on nested child arrays. Promise species/hooks and
// other exotic objects remain the application's responsibility.
export function observeDiscardedPromises(value, start = 0, seen = new WeakSet()) {
    if (value === null || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    try {
        if (Array.isArray(value)) {
            for (const key of Object.getOwnPropertyNames(value)) {
                const index = Number(key);
                if (!Number.isInteger(index) || index < start ||
                    index >= 0xffffffff || String(index) !== key) continue;
                const item = Object.getOwnPropertyDescriptor(value, key);
                if (item && 'value' in item) observeDiscardedPromises(item.value, 0, seen);
            }
        } else if (!(value instanceof SafeString)) {
            // Skip rendered fallbacks to avoid throwing on every unused element.
            // The intrinsic checks for a native Promise internal slot
            // (including across realms) without reading value.then.
            Promise.prototype.then.call(value, result => observeDiscardedPromises(result, 0, seen), () => {});
        }
    } catch {
        // Cleanup must not replace the original renderer error.
    }
}
