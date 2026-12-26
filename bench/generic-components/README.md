# Generic component inference

The installed 0.7.2 declarations preserve the generic bound for direct calls. This is useful for simple generic values, but not sufficient to correlate multiple props. The probe uses two ordinary components: a list with a typed callback and a field whose selected key determines its value type. JSX and native function calls infer the relationship; direct renderer/factory calls extract the parameter type. The supported workaround is a TypeScript instantiation expression such as `List<Product>` or `Field<'price'>`. No wrapper, runtime cost, assertion or Lume-specific API is needed.

## Reproduce

Pack the approved commit 587de7e618e7b228a3d61c01a520bd62dcaee1db or this guide-only revision and install that tarball in an empty ESM consumer. Copy `probe.tsx` and [generic-components.tsx](../../scripts/consumer/generic-components.tsx) there. Use TypeScript 5.4.5 and 5.9.3:

```sh
tsc --strict --target ES2022 --module NodeNext --moduleResolution NodeNext \
    --jsx react-jsx --jsxImportSource lume-ssr generic-components.tsx
node --unhandled-rejections=strict generic-components.js

# Deliberately emits JS despite four type errors. Only run this synthetic probe.
tsc --strict --target ES2022 --module NodeNext --moduleResolution NodeNext \
    --jsx react-jsx --jsxImportSource lume-ssr probe.tsx
node --unhandled-rejections=strict probe.js
```

Repeat with `--module ESNext --moduleResolution Bundler`, and replace JSX flags with `--jsx react-jsxdev --jsxImportSource lume-ssr` or `--jsx react --jsxFactory h --jsxFragmentFactory Fragment`. Run the emitted JS on Node18.20.8 and24.24.0. The unspecialized probe is intentionally not a passing type test: its four valid direct calls produce TS2769 yet render exact HTML; four mismatched calls type-check but cause TypeError in the selected number formatter. The regular consumer fixture must compile and render without unexpected errors. It uses specialization, inferred and explicitly specialized JSX, direct native function calls, deferred JSX, a typed sequence mapper and negative checks for mismatched rows/callbacks, dependent values, missing props, scalar children, required keys, indexed and union props.

[Observed diagnostics and execution receipt](evidence.txt): twelve compiler configurations, 48 false rejections and 48 incorrectly accepted call sites (four of each per configuration); execution on both Node versions, 96 verified TypeErrors in total. Specialized fixture passed all twelve configurations and both runtimes. These counts are repetitions of the same four call sites, not independent distinct bugs. Existing declarations are unchanged. This does not claim generic inference for all overloaded or generic callable shapes; the bound-based direct helper contract remains, and TypeScript types do not validate external data.
