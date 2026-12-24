# Contributing to Lume SSR

Read [AGENTS.md](AGENTS.md) before changing the renderer. It contains the project constraints, commands, quality gates and writing rules.

## Start here

```sh
npm ci
npm test
npm run build:examples
```

Use Node 18+ for the core. Some examples need newer runtimes; their own instructions say so.

## Make a change

- Keep the renderer focused on HTML. Put routing, data fetching and browser behavior in application code or separate packages.
- Add a regression test with a bug or security fix. Update types and user docs if behavior or signatures change.
- Run the relevant packed-consumer, benchmark or site checks described in AGENTS.md.
- Work on the designated branch; use a focused Conventional Commit and explain why.

## Conduct

Be kind, be honest, assume good faith. Criticism of code is welcome; criticism of people is not.
