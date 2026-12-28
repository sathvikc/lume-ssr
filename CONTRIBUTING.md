# Contributing to Lume SSR

You can run the renderer tests with Node 18 or later. No install is needed:

```sh
node --test
```

For the full development checks, use Node 24 and npm:

```sh
npm ci
npm run validate
```

This runs the core tests with coverage, builds the JSX examples and installs the actual tarball into a temporary consumer. The consumer checks the packaged files, TypeScript exports and runnable examples. To see only coverage, use `npm run coverage`.

For a bug, start with a small test that fails before your change. Test a nearby input too: for example, a cursor may fail while producing its first row or after sending a row. Check the error the caller sees and whether the cursor is closed.

Read [AGENTS.md](AGENTS.md) for code and writing conventions, the [commit checklist](.github/COMMIT_CHECKLIST.md) before pushing, and the [release checklist](.github/RELEASE_CHECKLIST.md) before marking a new 0.x milestone. Build the [docs site](site/README.md) when changing public guides. Keep routing, storage and browser behavior in examples or separate packages, not the renderer.
