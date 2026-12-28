---
title: Client-Side Hydration Strategies
date: 2025-01-20
author: Jane Smith
tags: hydration, lume-js, alpine-js
---

# Add browser behavior

Lume SSR renders HTML. It does not maintain browser state or attach events to the elements it creates. Start with native links and forms; add JavaScript only for interactions that need it.

## Pass initial data

Use serializeState to embed data as JSON in a page. In your browser module, read its text content:

```javascript
const initial = JSON.parse(
  document.getElementById('__lume_state__').textContent
);
```

Only send values the visitor is allowed to see.

## Choose a client approach

- Lume.js: bind reactive state to attributes on existing HTML.
- Alpine.js: use its directives on server-rendered elements.
- Plain JavaScript: attach listeners directly when you only need a few interactions.

None of these is required by Lume SSR. This blog does not load a client library.
