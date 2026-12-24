import { createApp } from './app.js';

createApp().listen(8000, '127.0.0.1', () => {
    console.log('Buffered: http://127.0.0.1:8000/buffered');
    console.log('Streamed: http://127.0.0.1:8000/report');
});
