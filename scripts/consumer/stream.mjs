import assert from 'node:assert/strict';
import { h, htmlResponse, renderToStream, Suspense } from 'lume-ssr';

for (const path of ['jsx', 'render', 'utils', 'jsx-runtime', 'jsx-dev-runtime']) {
    await import('lume-ssr/' + path);
}

const decoder = new TextDecoder();
const read = async reader => decoder.decode((await reader.read()).value);
let release, reject;
const task = new Promise(resolve => { release = resolve; });
const abandoned = new Promise((_, no) => { reject = no; });
const page = ({ label, work }) => h('main', {}, h(Suspense, { fallback: label }, work));
const a = renderToStream(page, { label: 'first', work: task }, { nonce: 'firstNonce' }).getReader();
const b = htmlResponse(page, { props: { label: 'second', work: abandoned } }).body.getReader();
const shell = await read(a);
assert.match(shell, /data-lume-boundary="0".*>first<\/div>/);
assert.match(shell, /<script nonce="firstNonce">window/);
assert.match(await read(b), /data-lume-boundary="0".*>second<\/div>/);
const next = b.read();
await b.cancel();
reject(new Error('abandoned'));
assert.ok((await next).done);
release('<done>');
const chunk = await read(a);
assert.match(chunk, /data-lume-chunk="0">&lt;done&gt;<\/template>/);
assert.match(chunk, /<script nonce="firstNonce">\$lume/);
assert.ok((await a.read()).done);

const controller = new AbortController();
const response = htmlResponse(() => new Promise(() => {}), { signal: controller.signal });
const body = response.text();
controller.abort('gone');
await assert.rejects(body, error => error === 'gone');

const buffered = htmlResponse(page, {
    props: { label: 'unseen', work: Promise.resolve('<done>') },
    progressive: false,
    headers: { 'content-security-policy': "script-src 'none'" }
});
assert.equal(await buffered.text(), '<main>&lt;done&gt;</main>');
