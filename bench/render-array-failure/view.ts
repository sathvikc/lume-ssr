import { h, renderArray, renderToString, type SafeString } from 'lume-ssr';
import { renderArray as renderList } from 'lume-ssr/render';

type Markup = string | SafeString;
type Entry = Markup | PromiseLike<Markup>;
export type Trace = { calls: number; getterReads: number; lazyReads: number };

export function failingList(mode: string, gate: Promise<void>, primary: Error, secondary: Error,
    foreign: Promise<Markup>, trace: Trace): string | Promise<string> {
    // A report prepares one later row concurrently. It is already a renderer result,
    // not an unrelated promise hidden in an application object.
    const eager = h(async () => { await gate; throw secondary; });
    const lazy: PromiseLike<Markup> = {
        get then(): PromiseLike<Markup>['then'] { trace.lazyReads++; throw Error('unused lazy row'); }
    };
    const items: Entry[] = ['<li>Earlier</li>', '<li>Invalid</li>', eager, foreign];
    Object.defineProperty(items, 4, { enumerable: true, get() {
        trace.getterReads++;
        return '<li>Unused</li>';
    } });
    items[6] = lazy; // index 5 is intentionally absent
    const map = (item: Entry): Entry => {
        trace.calls++;
        if (item === '<li>Invalid</li>') throw primary;
        return item;
    };
    if (mode === 'getter') {
        Object.defineProperty(items, 1, { get() { throw primary; } });
    }
    if (mode === 'root-control') {
        // Existing root-array failure path owns these same eager child values.
        const children = [() => { trace.calls++; throw primary; }, eager, foreign, lazy];
        Object.defineProperty(children, 4, { get() { trace.getterReads++; return '<li>Unused</li>'; } });
        return renderToString(children);
    }
    return (mode === 'subpath' ? renderList : renderArray)(items, map);
}

export function validList() {
    const items = Object.freeze(['Tea & coffee', , '<data>']);
    const calls: string[] = [];
    const sync = renderArray(items, item => {
        if (item === undefined) throw Error('visited sparse hole');
        calls.push(item);
        return h('li', null, item);
    });
    if (typeof sync !== 'string') throw Error('lost sync result');
    return { sync, calls };
}
