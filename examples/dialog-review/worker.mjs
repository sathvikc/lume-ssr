// Optional fixture worker: Playwright requires Node20+, but the server can
// run on the actual supported Node18 binary. This is test-only IPC.
import { startServer } from './server.mjs';
let app;
process.on('message', async ({ id, command, value }) => {
    try {
        let result;
        if (command === 'start') {
            app = await startServer(value);
            result = { origin: app.origin, node: process.version };
        } else if (command === 'submissions') result = app.submissions;
        else if (command === 'release') app.release();
        else if (command === 'close') await app.close();
        else throw Error('Unknown fixture command');
        process.send({ id, result }, () => { if (command === 'close') process.disconnect(); });
    } catch (error) { process.send({ id, error: String(error) }); }
});
