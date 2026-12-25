import { createApp } from './app.js';

const app = createApp();
const address = await app.listen({ port: 8000, host: '127.0.0.1' });
console.log(address + '/report');
console.log(address + '/buffered');
