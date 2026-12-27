import { h, sequenceResponse } from 'lume-ssr';
export default { fetch(request) {
    const q = new URL(request.url).searchParams.get('q') || '';
    return sequenceResponse(() => (async function* () {
        yield q; yield 'Ready & checked';
    })(), {
        signal:request.signal,
        before:()=>h('h1',null,'Report'),
        render:row=>h('p',null,row),
        after:()=>h('footer',null,'Done')
    });
}};
