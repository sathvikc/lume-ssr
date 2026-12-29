# Quick start

Build an HTML greeting. You need Node.js 18+; no compiler is required unless you choose JSX.

## Install the development package

The standalone line uses 0.x releases; npm's historical 1.0.0 is different. Once 0.13.2 is published, install it explicitly:

```sh
npm install lume-ssr@0.13.2
```

Check availability with `npm view lume-ssr@0.13.2 version`. New standalone releases use the `next` channel; do not install historical `latest` by accident.

Before publication, install the local development package (Git and npm required):

```sh
git clone --branch evolution/standalone-ssr --single-branch https://github.com/sathvikc/lume-ssr.git
cd lume-ssr
tarball="$(pwd)/$(npm pack --silent)"
cd ..
mkdir lume-demo && cd lume-demo
npm init -y
npm pkg set type=module
npm install --offline --ignore-scripts --no-audit --no-fund "$tarball"
```

## Render an element

Save this as `demo.mjs` and run `node demo.mjs`.

```js
import { h, renderToString } from 'lume-ssr';

const Greeting = ({ name }) => h('p', null, 'Hello ', name);
console.log(await renderToString(Greeting, { name: 'A & B' }));
```

Output:

```html
<p>Hello A &amp; B</p>
```

## Use typed JSX instead

Run `npm install --save-dev --save-exact typescript@5.9.3`. Add a `tsconfig.json`:

```json
{
  "compilerOptions": {
    "module": "NodeNext",
    "target": "ES2022",
    "jsx": "react-jsx",
    "jsxImportSource": "lume-ssr",
    "strict": true
  },
  "include": ["page.tsx"]
}
```

Save this as `page.tsx`:

```tsx
import { renderToString } from 'lume-ssr';

const Greeting = ({ name }: { name: string }) => <p>Hello {name}</p>;
console.log(await renderToString(<Greeting name="A & B" />));
```

Run `npx tsc`, then `node page.js`. It prints the same HTML.

Next: [render a full page](rendering.md) or [see the JSX options](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/api-elements.md#jsx-setup).
