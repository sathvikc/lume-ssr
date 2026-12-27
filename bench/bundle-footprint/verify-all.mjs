import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const build=JSON.parse(readFileSync('bundle-results.json'));
const names=[...new Set(build.results.map(r=>r.name))];
const nodes=[process.execPath,'node_modules/node-linux-x64/bin/node'];
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const probe=(node,file,name)=>JSON.parse(execFileSync(node,['--unhandled-rejections=strict','verify-one.mjs',file,name],{encoding:'utf8',timeout:30000}));
const result={hosts:[],bodyChecks:{}};
let first;
for(const node of nodes){
    const version=execFileSync(node,['--version'],{encoding:'utf8'}).trim();
    const expected={};for(const name of names)expected[name]=probe(node,'fixtures/'+(name==='auto'?'auto-source':name)+'.mjs',name);
    if(first)assert.deepEqual(expected,first);else first=expected;
    let bundles=0,http=0,heads=0;
    for(const row of build.results){
        const observed=probe(node,'out/'+row.file,row.name);
        assert.deepEqual(observed,expected[row.name],row.file+' at '+version);
        bundles++;http+=observed.results.length;heads+=observed.results.filter(q=>q.method==='HEAD').length;
    }
    const unsafe=probe(node,'out/unsafe-global-shake.mjs','mixed');
    assert(unsafe.results[0].body.includes('<b>Reviewed fixed markup</b>'));
    assert(!unsafe.results[0].body.includes('data-probe'));
    assert(expected.mixed.results[0].body.includes('data-probe="registered"'));
    result.hosts.push({version,bundles,http,heads,unbundled:names.length,sourceDigests:Object.fromEntries(Object.entries(expected).map(([k,v])=>[k,sha(v)]))});
}
const bodies=Object.fromEntries(Object.entries(first).map(([name,value])=>[name,value.results[0].body]));
const html='<main><h1>Report</h1><p title="&lt;script&gt; &amp; &quot;tea&quot; 😀">&lt;script&gt; &amp; &quot;tea&quot; 😀</p></main>';
for(const name of ['sync-root','sync-subpath','auto','dev','resolved','buffered-native'])assert.equal(bodies[name],html,name);
assert.equal(bodies['escape-root'],'&lt;script&gt; &amp; &quot;tea&quot; 😀');
assert.equal(bodies['escape-subpath'],bodies['escape-root']);
assert.equal(bodies['root-value'],'<h1>Trusted fixed title</h1><p>Fixed markup</p>');
assert.equal(bodies['subpath-value'],bodies['root-value']);
assert.equal(bodies.ordered,'<h1>Report</h1><p>&lt;script&gt; &amp; &quot;tea&quot; 😀</p><p>Ready &amp; checked</p><footer>Done</footer>');
assert.match(bodies.progressive,/data-lume-boundary="0"/);
assert.match(bodies.progressive,/<template data-lume-chunk="0"><p>&lt;script&gt; &amp; &quot;tea&quot; 😀<\/p><\/template>/);
assert.equal((bodies.progressive.match(/<script nonce="local-probe">/g)||[]).length,2);
assert.equal(first.a11y.results[0].headers['x-warning-count'],'1');
assert.equal(bodies.mixed,'<p data-probe="registered"><b>Reviewed fixed markup</b>&lt;script&gt; &amp; &quot;tea&quot; 😀</p>');
assert.deepEqual(first.dynamic.results.filter(x=>x.method==='GET').map(x=>x.body),['function','function','undefined']);
assert.equal(bodies.unused,'Plain native response');
result.bodyChecks=bodies;
writeFileSync('source-responses.json',JSON.stringify(first,null,2));
console.log(JSON.stringify(result,null,2));
