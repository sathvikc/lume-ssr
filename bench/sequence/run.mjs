import { spawnSync } from 'node:child_process';
import { cpus, platform, arch, release } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [baseline,candidate,duplicate] = process.argv.slice(2);
if (![baseline,candidate,duplicate].every(Boolean)) throw Error('Pass absolute paths to the three installed consumers');
const worker = join(dirname(fileURLToPath(import.meta.url)), 'worker.mjs');
const output = {node:process.version,platform:platform(),arch:arch(),kernel:release(),cpu:cpus()[0].model,runs:[]};
function run(spec, workload) {
    const result = spawnSync(process.execPath,['--expose-gc','--unhandled-rejections=strict',worker,spec[0],spec[1],workload],{encoding:'utf8'});
    if (result.status!==0) throw Error(result.stderr || 'Worker failed');
    return JSON.parse(result.stdout);
}
for (const workload of ['immediate','paused']) {
    for (const [name,a,b,reverse] of [
        ['candidate-1',[baseline,'manual'],[candidate,'sequence'],false],
        ['candidate-2',[baseline,'manual'],[candidate,'sequence'],true],
        ['duplicate-aa',[baseline,'manual'],[duplicate,'manual'],false]
    ]) {
        const pairs=[];
        for (let i=0;i<7;i++) {
            const order = Boolean(i%2) !== reverse ? [b,a] : [a,b];
            const [first,second]=order.map(spec=>run(spec,workload));
            pairs.push({order:order[0]===a?'AB':'BA',a:order[0]===a?first:second,b:order[0]===a?second:first});
        }
        output.runs.push({workload,name,pairs});
    }
}
console.log(JSON.stringify(output,null,2));
