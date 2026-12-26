// Pass the old and candidate package entries as absolute paths.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
const [oldEntry, newEntry] = process.argv.slice(2);
const old = await import(pathToFileURL(oldEntry));
const next = await import(pathToFileURL(newEntry));
const inputs = [{}, { head:'<title>Report</title>', body:'<main>Report</main>', lang:'ar', htmlAttrs:{dir:'rtl'}, bodyAttrs:{className:'app'} }, { head:['<title>x</title>','<meta name="description" content="x">'], body:Array.from({length:30},(_,i)=>'<p>'+i+'</p>') }];
for (const options of inputs) {
    assert.equal(old.renderDocument(options),next.renderDocument(options));
    assert.equal(await old.renderDocument({...options,body:Promise.resolve(options.body ?? '')}),await next.renderDocument({...options,body:Promise.resolve(options.body ?? '')}));
}
const measure = renderer => {
    let bytes = 0;
    const start = performance.now();
    for(let i=0;i<100000;i++) bytes += renderer.renderDocument(inputs[i%inputs.length]).length;
    return {ms:performance.now()-start,bytes};
};
const pairs = [];
measure(old); measure(next);
for(let i=0;i<8;i++) {
    const aa = [measure(old),measure(old)];
    let a,b;
    if(i%2) { b=measure(next);a=measure(old); } else { a=measure(old);b=measure(next); }
    assert.equal(a.bytes,b.bytes);
    pairs.push({aa,a,b});
}
console.log(JSON.stringify({node:process.version,pairs},null,2));
