// Same frozen worker as 0.5.0; compare the sequence path on both versions.
import { spawnSync } from 'node:child_process';
import { cpus, platform, arch, release } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const [baseline,candidate,duplicate] = process.argv.slice(2);
if (![baseline,candidate,duplicate].every(Boolean)) throw Error('Pass absolute installed 0.5.0, 0.5.1 and duplicate 0.5.0 paths');
const worker = join(dirname(fileURLToPath(import.meta.url)), 'worker.mjs');
const output = {node:process.version,platform:platform(),arch:arch(),kernel:release(),cpu:cpus()[0].model,runs:[]};
function run(root, workload) {
    const result = spawnSync(process.execPath,['--expose-gc','--unhandled-rejections=strict',worker,root,'sequence',workload],{encoding:'utf8'});
    if (result.status!==0) throw Error(result.stderr || 'Worker failed');
    return JSON.parse(result.stdout);
}
for (const workload of ['immediate','paused']) {
    for (const [name,a,b,reverse] of [
        ['patch-1',baseline,candidate,false],['patch-2',baseline,candidate,true],['duplicate-aa',baseline,duplicate,false]
    ]) {
        const pairs=[];
        for (let i=0;i<7;i++) {
            const order = Boolean(i%2) !== reverse ? [b,a] : [a,b];
            const [first,second]=order.map(root=>run(root,workload));
            pairs.push({order:order[0]===a?'AB':'BA',a:order[0]===a?first:second,b:order[0]===a?second:first});
        }
        output.runs.push({workload,name,pairs});
    }
}
console.log(JSON.stringify(output,null,2));
