import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {pathToFileURL} from 'node:url';
const {h,renderToString,renderArray,renderChildren}=await import(pathToFileURL(process.argv[2]));
const foreign=runInNewContext(`(() => {
    const a=Object.freeze(['<other>',Promise.resolve('&')]);
    return {a,p:Promise.resolve(a)};
})()`);
assert.equal(await renderChildren([foreign.p,foreign.a,foreign.p]),
    '&lt;other&gt;&amp;&lt;other&gt;&amp;&lt;other&gt;&amp;');
const cycle=runInNewContext(`(() => {
    const a=[]; const p=Promise.resolve(a); a.push(p); return p;
})()`);
await assert.rejects(renderToString(cycle),/Cyclic asynchronous render array/);
await assert.rejects(renderChildren([cycle]),/Cyclic asynchronous render array/);
let started=0;
const lazy={get then(){started++;return resolve=>resolve('unused');}};
assert.equal(String(h('img',{alt:'still'},lazy)),'<img alt="still" />');
assert.equal(started,0);
const args=[];
assert.equal(await renderArray([1,2,3],function(n){args.push(arguments.length);return Promise.resolve(String(n));}),'123');
assert.deepEqual(args,[1,1,1]);
console.log(JSON.stringify({node:process.version,crossRealm:'shared bytes and root/child cycle rejection',lazyStarts:started,renderArrayArgumentCounts:args}));
