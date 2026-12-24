import assert from 'node:assert/strict';
import { h, htmlResponse, renderToStream, renderDocument, Suspense } from 'lume-ssr';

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

// A full document with composed slots retains body registration and escaping.
let finish;
const pendingBody = new Promise(resolve => { finish = resolve; });
const documentResponse = htmlResponse(() => renderDocument({
    head: [h('title', null, '<doc>'), Promise.resolve(h('meta', { name: 'robots', content: 'noindex' }))],
    body: [h('header', null, 'Header'), h(Suspense, { fallback: 'Loading' }, pendingBody)]
}), { nonce: 'documentNonce' });
const documentReader = documentResponse.body.getReader();
const documentShell = await read(documentReader);
assert.match(documentShell, /<title>&lt;doc&gt;<\/title><meta name="robots" content="noindex" \/>/);
assert.match(documentShell, /<header>Header<\/header><div data-lume-boundary="0"/);
finish('<done>');
assert.match(await read(documentReader), /&lt;done&gt;/);
assert.ok((await documentReader.read()).done);

const documentAbort = new AbortController();
let rejectMetadata;
const metadata = new Promise((_, reject) => { rejectMetadata = reject; });
const abortedDocument = htmlResponse(() => renderDocument({
    head: [metadata], body: h('main', null, 'Buffered')
}), { signal: documentAbort.signal, progressive: false });
const abortedBody = abortedDocument.text();
documentAbort.abort('aborted metadata');
await assert.rejects(abortedBody, reason => reason === 'aborted metadata');
rejectMetadata(new Error('late metadata'));
await new Promise(resolve => setTimeout(resolve, 0));

// Skipping a lazy query must not start it. Native rejections still need observation.
let starts = 0;
const lazy = { then(resolve) { starts++; resolve('unused'); } };
const skipped = htmlResponse([lazy, Promise.reject(new Error('unused'))], {
    signal: AbortSignal.abort('already gone')
});
await assert.rejects(skipped.text(), err => err === 'already gone');
const rows = [Promise.reject(new Error('early row')), , Promise.reject(new Error('late row'))];
Object.defineProperty(rows, 1, { get() { throw new Error('<offline>'); } });
const recovered = htmlResponse(() => h(Suspense, {
    fallback: lazy, onError: err => err.message
}, Promise.resolve(rows)), { progressive: false });
assert.equal(await recovered.text(), '&lt;offline&gt;');
await new Promise(resolve => setTimeout(resolve, 0));
assert.equal(starts, 0);
