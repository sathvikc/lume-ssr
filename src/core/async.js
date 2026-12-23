// Promises from other realms do not share our Promise constructor.
export function isThenable(value) {
    return value != null && typeof value.then === 'function';
}

// Once the first async result appears, observe all siblings together.
// The async mapper turns subsequent synchronous throws into rejections too.
export function joinAsync(items, index, first, render) {
    const rest = items.slice(index + 1).map(async item => render(item));
    return Promise.all([first, ...rest]).then(parts => parts.join(''));
}

// JSX eagerly starts promises even in unused fallbacks or after a failed
// root. Observe that work without calling any skipped component functions.
export function observeUnused(value) {
    if (Array.isArray(value)) {
        for (const child of value) observeUnused(child);
    } else if (isThenable(value)) {
        Promise.resolve(value).then(observeUnused).catch(() => {});
    }
}

// A void/raw element (or a synchronous render failure) discards inputs.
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
        } else {
            // The intrinsic checks for a native Promise internal slot
            // (including across realms) without reading value.then.
            Promise.prototype.then.call(value, result => observeDiscardedPromises(result, 0, seen), () => {});
        }
    } catch {
        // Cleanup must not replace the original renderer error.
    }
}
