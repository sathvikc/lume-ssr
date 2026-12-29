---
layout: home
title: Render HTML on the server
description: Render HTML from JavaScript or typed JSX.
hero:
  tagline: Render a page, a fragment or a Fetch response. No runtime dependencies or client framework.
  actions:
    - text: Try Lume SSR
      link: quickstart.md
    - text: Browse examples
      link: examples.md
    - text: Source on GitHub
      link: https://github.com/sathvikc/lume-ssr
features:
  - title: Plain JavaScript or JSX
    details: Use h() without a compiler, or choose typed JSX.
    link: quickstart.md
  - title: HTML, streams and Fetch
    details: Render a file, respond to a request or stream slow sections.
    link: rendering.md
  - title: Explicit trust boundaries
    details: Text children are escaped; your app controls trusted markup.
    link: safety.md
---

## A reusable component

```js
import { h, renderToString } from 'lume-ssr';

function Greeting({ name }) {
    return h('p', null, 'Hello ', name);
}
console.log(await renderToString(Greeting, { name: 'A & B' }));
```

The result is `<p>Hello A &amp; B</p>`.

## When to use it

Use it in an existing server, a static generator or a small app with native links and forms. Your app owns routing, data and authentication. No Lume.js needed.

See the [measured mixed static-rendering comparison](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/bench/mixed/README.md) for actual workloads and limits. The [app-level feature comparison with Kita and Preact](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/bench/app-adoption/README.md) covers real native forms and ordered streams.

This documentation covers standalone Lume SSR 0.13.2. [Try it locally](quickstart.md) or [browse working examples](examples.md).
