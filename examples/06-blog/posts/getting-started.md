---
title: Getting Started with Lume-SSR
date: 2025-01-15
author: John Doe
tags: tutorial, ssr, javascript
---

# Getting started

Lume SSR turns JavaScript components into HTML. It has no runtime dependencies. JSX is optional, and you can use the renderer without Lume.js or any browser framework.

## Render a greeting

With the local package installed, save this as hello.mjs:

```javascript
import { h, renderToString } from 'lume-ssr';
const Greeting = ({ name }) => h('h1', null, 'Hello ', name);
console.log(await renderToString(Greeting, { name: 'World' }));
```

Run node hello.mjs. The result is an HTML heading that says Hello World. Text passed as children is escaped automatically.

## Next step

Use the same component in an existing server or write the result to a static file. Your application chooses how to handle requests and browser interactions.
