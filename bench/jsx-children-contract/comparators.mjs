import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const req = createRequire(join(process.argv[2], 'package.json'));
const { h } = await import(pathToFileURL(req.resolve('preact')).href);
const preact = await import(pathToFileURL(req.resolve('preact-render-to-string')).href);
const { createElement: kita } = await import(pathToFileURL(req.resolve('@kitajs/html')).href);
const renderToString = preact.renderToString ?? preact.default;
const text = '<img src=x> &copy;';
const Scalar = ({ children }) => h('p', null, children.trim());
console.log('preact scalar', renderToString(h(Scalar, null, 'hello')));
console.log('preact escaped', renderToString(h('p', null, text)));
console.log('kita default', kita('p', null, text));
console.log('kita safe', kita('p', { safe: true }, text));
