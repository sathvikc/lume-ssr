import { jsx } from 'jsx-async-runtime/jsx-runtime';
import { html, jsxToStream } from 'jsx-async-runtime';
import { shell, tail } from './report.mjs';

function JarRow({ id, name, available }) {
    return jsx('tr', { 'data-row': id, children: [
        jsx('th', { scope: 'row', children: id }),
        jsx('td', { children: name }),
        jsx('td', { children: available })
    ] });
}

// Direct native async-iterable path in jsx-async-runtime 4.0.1.
// Its stream chunks are strings; HTTP encodes using Web Streams.
export function jarReport(openRows, signal) {
    async function* elements() {
        for await (const row of openRows(signal)) yield JarRow(row);
    }
    return jsxToStream([html(shell), elements(), html(tail)]);
}

export function jarHttp(openRows, signal) {
    return jarReport(openRows, signal).pipeThrough(new TextEncoderStream());
}
