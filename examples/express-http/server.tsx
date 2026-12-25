import { createApp, type CompressionMode } from './app.js';

const mode = process.argv[2] ?? 'off';
if (!['off', 'default', 'flush'].includes(mode)) throw new Error('Expected off, default or flush');

createApp({ compressionMode: mode as CompressionMode }).listen(8000, '127.0.0.1', () => {
    console.log('Buffered: http://127.0.0.1:8000/buffered');
    console.log('Streamed: http://127.0.0.1:8000/report');
    console.log('Native form: http://127.0.0.1:8000/form');
});
