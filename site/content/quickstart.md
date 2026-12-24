# Quick start

Node.js 18 or later runs the renderer. JSX is optional and requires a compiler.

## Install the development package

Version 0.3.4 is not published. The historical npm latest release is 1.0.0, not the version documented here. Install a tarball from the pinned development source instead (Git and npm required):

```sh
git clone https://github.com/sathvikc/lume-ssr.git
cd lume-ssr
git checkout --detach c51ceb062ed999470f83a88c5c673a041350ce06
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

Next, see [rendering HTML](rendering.md), or consult the [JSX setup reference](docs/api-reference.md#jsx-setup) for classic JSX, components with children and multiple JSX providers.
