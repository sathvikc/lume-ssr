---
layout: home
title: Render HTML on the server
description: Lume SSR turns JavaScript functions and typed JSX into HTML without runtime dependencies.
hero:
  tagline: Write functions that return HTML elements. Use them to build a file, respond to a request or render part of a page. No client framework required.
  actions:
    - text: Try Lume SSR
      link: quickstart.md
    - text: Browse examples
      link: examples.md
    - text: Source on GitHub
      link: https://github.com/sathvikc/lume-ssr
features:
  - title: Plain JavaScript or JSX
    details: Call h() directly, or use an optional JSX compiler with TypeScript types.
    link: quickstart.md
  - title: HTML, streams and Fetch
    details: Render a string, a whole document or a response. Stream slow sections when needed.
    link: rendering.md
  - title: Explicit trust boundaries
    details: Text children are escaped. Know when application-controlled HTML is required.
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

Use Lume SSR in an existing server, a static generator or a small HTML-over-the-wire application. Your app owns routing, validation, data access and authentication. Ordinary rendering requires neither browser JavaScript nor Lume.js. This is a renderer, not a full-stack framework.

This site describes the unpublished 0.3.4 development branch. Start with the [local package installation](quickstart.md) or read the [API reference](docs/api-reference.md).
