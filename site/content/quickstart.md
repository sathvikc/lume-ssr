# Quick start

Build an HTML greeting. You need Node.js 18+; no compiler is required unless you choose JSX.

## Install

Create a project and install the package from npm:

```sh
mkdir lume-demo && cd lume-demo
npm init -y
npm pkg set type=module
npm install lume-ssr@next
```

The standalone 0.x line is published under the `next` tag. A plain `npm install lume-ssr` still resolves to the older 1.0.0 release, which is a different codebase.

To try the current source instead, pack a checkout of `main` and install the tarball (Git and npm required):

```sh
git clone https://github.com/sathvikc/lume-ssr.git
tarball="$(cd lume-ssr && pwd)/$(cd lume-ssr && npm pack --silent)"
mkdir lume-demo && cd lume-demo
npm init -y
npm pkg set type=module
npm install --ignore-scripts --no-audit --no-fund "$tarball"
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

Next: [render a full page](rendering.md) or [see the JSX options](https://github.com/sathvikc/lume-ssr/blob/main/docs/api-elements.md#jsx-setup).
