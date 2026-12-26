import { h as lume, raw, renderToString, renderSequence } from 'lume-ssr';
import { createElement as kita, escapeHtml } from '@kitajs/html';
import { h as preact } from 'preact';
import { renderToString as preactString } from 'preact-render-to-string';

const lumeView = { h: lume, text: value => value, render: renderToString };
const kitaView = { h: kita, text: value => escapeHtml(String(value)), render: value => value };
const preactView = { h: preact, text: value => value, render: preactString };
export const views = { lume: lumeView, manual: lumeView, kita: kitaView, preact: preactView };

export function ordered(engine, fragments, signal) {
    if (engine === 'lume') {
        return renderSequence(work => fragments(work, raw, value => value), { signal });
    }
    return fragments(signal, value => value, views[engine].render);
}
