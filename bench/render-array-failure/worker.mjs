import { createServer } from 'node:http';
import { runInNewContext } from 'node:vm';
import { failingList, validList } from './view.js';

const mode = process.argv[2];
const primary = Error('row validation failed');
const secondary = Error('secondary renderer rejection');
let release, rejectForeign, independent;
const gate = new Promise(resolve => { release = resolve; });
const foreign = mode === 'subpath' || mode === 'root-control'
    ? runInNewContext('new Promise((_,reject)=> expose(reject))', { expose: reject => { rejectForeign = reject; } })
    : runInNewContext('Promise.resolve("<li>Foreign</li>")');
const trace = { calls: 0, getterReads: 0, lazyReads: 0 };
const server = createServer((req, res) => {
    if (req.url === '/valid') {
        res.end(JSON.stringify(validList()));
    } else if (req.url === '/independent') {
        independent = res;
        res.writeHead(200);
        res.write('first;');
    } else if (req.url === '/broken') {
        try {
            failingList(mode, gate, primary, secondary, foreign, trace);
            res.statusCode = 200;
            res.end('unexpected success');
        } catch (error) {
            res.statusCode = error === primary ? 500 : 599;
            res.end(error === primary ? 'row validation failed' : 'unexpected error');
            process.send({ kind: 'primary', exact: error === primary, ...trace });
        }
    } else res.writeHead(404).end();
});
server.listen(0, '127.0.0.1', () => process.send({ kind: 'ready', port: server.address().port }));
process.on('message', message => {
    if (message === 'reject') {
        release();
        rejectForeign?.(Error('secondary foreign rejection'));
        setImmediate(() => process.send({ kind: 'settled', ...trace }));
    } else if (message === 'complete') {
        independent.end('last');
        server.close(() => process.disconnect());
    }
});
