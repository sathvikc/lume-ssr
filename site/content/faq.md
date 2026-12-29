# FAQ

## Is Lume SSR a framework?

No. It renders HTML. Your application chooses a server, router, database and client behavior.

## Do I need Lume.js or Lume Docs?

No. Lume SSR has no runtime dependencies. Lume Docs is the separate build tool for this documentation website. Lume.js is an optional client library.

## Why does my output contain escaped markup?

Strings passed as element children are text. If you intentionally render trusted HTML, consult the [safety guide](safety.md) first. Root strings already mean trusted HTML; for text-only output, use a Fragment.

## Why is my component result a promise?

An asynchronous component can return a Promise. Await the rendering result. The synchronous path still returns a string.

## Why does Suspense not replace a fallback?

Progressive swaps require scripts and supported HTML placement; pass an unevaluated component function into the stream. A boundary registered after an async component has awaited is not picked up as a progressive boundary. See [Suspense](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/api-streams.md#suspense). Resolved rendering is often simpler.

## Where is the package on npm?

Standalone 0.x releases use the npm `next` channel. The historic npm 1.0.0 is different. Check whether 0.13.2 is published, or use the [local installation instructions](quickstart.md).

## Which runtimes are supported?

The core uses standard web APIs and has no Node-specific imports. See [runtime portability](https://github.com/sathvikc/lume-ssr/blob/evolution/standalone-ssr/docs/portability.md) for version-specific tests and their limits. For a new host, test the actual application and transport rather than relying on a broad compatibility claim.
