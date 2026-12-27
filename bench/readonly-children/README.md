# Readonly child inputs without casts

**Review correction:** The first unpublished 0.10.0 candidate was blocked for accepting readonly narrow shapes that the factory flattens or filters. Read the [conservative shape correction and final receipts](shape/README.md). The original baseline/candidate matrices below are preserved as historical evidence; the [corrected original matrix](corrected.json) retains all216 legitimate diagnostic fixes.

**Decision:** 0.10.0 widens one existing input contract; runtime unchanged. Native rendering already accepts stable frozen arrays and promises that reveal them. The previous Child type rejected ordinary immutable JSX fragments, so a developer had to copy or cast data solely to satisfy the declarations.

```tsx
import { type Component } from 'lume-ssr';

const actions = [
    <button type="button">Save</button>,
    <button type="button">Cancel</button>
] as const;

const Panel: Component<{ title: string }> = async ({ title, children = [] }) =>
    <section><h2>{title}</h2>{children}</section>;

const page = <Panel title="Settings">{actions}</Panel>;
```

The public Child array member is now readonly Child[] (both mutable and readonly input arrays are assignable). renderChildren accepts a readonly list. JSX-managed attributes accept safe readonly input arrays and tuples, preserving required props, discriminants, member type and tuple shape; the review correction restricts newly accepted narrow shapes to stable inputs rather than claiming arbitrary readonly shape normalization. A function component still receives a fresh mutable normalized array under the existing factory contract; arrays are flattened and null/boolean holes filtered exactly as before. A promise remains a child until rendering. No new runtime freezing, copying policy, React-style props or generic direct-call inference claim.

**Compatibility:** Reading a resolved Child into an explicitly mutable array union can now fail. The [read-side probe](read-side.ts) compiled before and triggers TS2322 after; [accept readonly Child[] instead](read-side-migration.ts), or deliberately copy before mutation. That public union expansion warrants a 0.x minor version rather than a patch. Keeping separate nearly identical child input/output unions would be misleading because promises and publicly typed values can genuinely contain readonly arrays. This is not a promise that all values are at runtime frozen or an HTML sanitizer.

Relevant TypeScript references: [ReadonlyArray and readonly tuples](https://www.typescriptlang.org/docs/handbook/2/objects.html#the-readonlyarray-type), [JSX checking and transforms](https://www.typescriptlang.org/docs/handbook/jsx.html).

## Frozen installed proof

[Scope](PROTOCOL.md), [actual valid probe](probe.tsx), [negative controls](negative.tsx), [annotated component regressions](annotated.tsx). Both TypeScript5.4.5 and5.9.3, NodeNext/Bundler, classic/automatic/development JSX: 18 diagnostics in each of twelve configurations on installed0.9.3, zero on the candidate (216 repetitions, not 216 independent defects). The baseline compiler invocation emits JS despite those errors for this controlled fixture; actual Node18.20.8 and24.24.0 both render the exact intended output on both installs. Each phase's24 executions have the same receipt SHA-256 c9132d70a8608ad0d38af434adad656c65c8d031d8650fc09a50c932d159a2ec.

The fixture renders frozen nested child arrays, native promises resolving those arrays, intrinsic JSX, direct h and Fragment/Suspense, an annotated async slot that mutates its own normalized children array (not the frozen inputs), generic list items and callbacks returning readonly tuples, narrow string/discriminated/required tuple inputs, renderChildren, resolved htmlResponse and ordered response source/before/render/after. Literal markup-looking text escapes and intentional SafeString remains trusted; original arrays stay frozen and unchanged. Fifteen falsifiable negative controls preserve rejection of non-child objects/functions and promises of them, missing required props/children, wrong members/tuple/discriminant, scalar-only children, incorrect generic callback, non-child ordered data without mapper, and known native value types. The standard packed suite additionally executes five annotated readonly tuple/list/spread successes and four negative shape controls. Existing generic inference, indexed props and key behavior remain covered by their earlier fixtures.

[Baseline diagnostics and runtime receipt](baseline.json) · [Candidate receipt](candidate.json). The read-side widening is observed in all twelve configurations; the migration compiles in both versions. This is a type correction only. No client script generated and no new browser behavior claim; runtime source is byte-identical.

## Provider coexistence

The old same-project mixed per-file classic pragma under another provider's automatic config is a **pre-existing TS5.4.5 limitation**. The exact [ordinary classic fixture](mixed-classic.tsx) with React18.3.1/@types/react18.3.33 produces identical [diagnostics](mixed-classic-ts54.txt) on the old and new installed package with TS5.4.5, `--jsx react-jsx --jsxImportSource react`; the same fixture compiles on both when configured separately with `--jsx react`. No unrelated compatibility fix or new claim.


The existing provider-only, plain import, unknown global tag and React-invalid-tag controls remain. TS5.9.3 retains the original mixed per-file classic/automatic gate. TS5.4.5 runs scoped automatic and separately configured classic with the same actual providers installed. The candidate files additionally use a frozen Lume JSX list under both transforms. Provider versions are React18.3.1/@types18.3.33, React19.3.1/@types19.3.4, Preact11.3.0 and Hono5.0.5. All sixteen supported TS5.4 configurations pass on both old and new packages; all sixteen original mixed-file TS5.9 configurations pass on the candidate. [Actual provider receipt](coexistence.txt). This checks declaration isolation, not interoperability of provider virtual-node values. Lume's deliberately permissive native attribute interface and runtime ref/event filtering are unchanged.

## Package and replay

Exact baseline b5e4ac67dad1948133881c5b4395ba4626ed5c3e, archive78,670B SHA-256 b3e374d57a6d5ab6f003e8c80cbc46f2395265bf38976cdd8e8f6f7fa7db7cf4. The installed declaration matrix candidate before the final mixed-configuration documentation caveat was SHA-2563c72cf80a0a0f3621855936550341e17cf54617455c0056eedf54cc21da55d82; only docs/api-elements.md changes between that archive and the first review candidate0.10.0 pack79,198B SHA-2568bd73fd59e1982b742cd0055fb59a1d1a7aa60d998f3dbb15d95d992bf34950c. Both full packed checks of that first candidate passed, but independent review subsequently blocked it. The quoted79,198B archive is historical, superseded by the corrected candidate in shape/README.md. Same55 package files and all13 runtime files remain exact; no dependency or performance claim.

Core217 strict tests on each host, prior HTTP2 receipt byte-identical, paused50k ordered digest and5,037,842 bytes/50,002 chunks with one release and no abort exact. Both pinned Docs0.44.0 mounts pass17 HTML/777 local links/assets/359 fragments/34 GET+HEAD/404. There is no new browser run because the runtime and demonstrated HTML bytes are unchanged.

Pack and install exact A and B into separate ESM consumers. Install tools separately (typescript@5.4.5, typescript59@npm:typescript@5.9.3, node-linux-x64@18.20.8). Run:

```sh
node bench/readonly-children/matrix.mjs /path/to/a /path/to/tools baseline
node bench/readonly-children/matrix.mjs /path/to/b /path/to/tools candidate
node scripts/check-package.mjs /path/to/tools/node_modules/typescript/bin/tsc /path/to/node18
node scripts/check-package.mjs /path/to/tools/node_modules/typescript59/bin/tsc /path/to/node18
TYPESCRIPT_VERSION=5.4.5 node scripts/check-jsx-coexistence.mjs
TYPESCRIPT_VERSION=5.9.3 node scripts/check-jsx-coexistence.mjs
```

For the supported old-package provider control, copy the current coexistence script into a separate exact baseline checkout and apply [provider-baseline.patch](provider-baseline.patch) there to restore its ordinary pre-readonly Lume JSX. Run the same TS5.4 command. For the pre-existing mixed failure, copy mixed-classic.tsx as classic.tsx into separately installed baseline and candidate consumers with React18.3.1/@types/react18.3.33 and TS5.4.5, then compare these two compile invocations:

```sh
tsc --strict --noEmit --target ES2022 --module NodeNext --moduleResolution NodeNext \
  --jsx react-jsx --jsxImportSource react classic.tsx
tsc --strict --noEmit --target ES2022 --module NodeNext --moduleResolution NodeNext \
  --jsx react classic.tsx
```

The first fails on both; the second passes. No change to TypeScript's namespace selection is being shipped.
