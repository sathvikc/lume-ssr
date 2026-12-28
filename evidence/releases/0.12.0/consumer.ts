import { DatabaseSync } from 'node:sqlite';
import { h, renderSequence, sequenceResponse } from 'lume-ssr';
const body = renderSequence(() => ['Tea', '<script> plain text'].values());
type Row = { name: string };
function* rows(): Generator<Row> { yield {name: '<Filter>'}; }
const mapped = sequenceResponse(rows, { render: row => h('p', null, row.name) });
const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE t (name TEXT); INSERT INTO t VALUES ('Tea & coffee');");
const native = sequenceResponse(() => db.prepare('SELECT name FROM t').iterate(), {
    render(row) {
        if (typeof row !== 'object' || row === null || !('name' in row) || typeof row.name !== 'string') {
            throw new TypeError('Invalid SQLite row');
        }
        return h('li', null, row.name);
    }
});
console.log(await new Response(body).text(), await mapped.text(), await native.text());
db.close();
