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
