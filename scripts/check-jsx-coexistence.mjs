// Optional, isolated TypeScript compatibility check for the packed package.
// Run at the repository root. Only the temporary consumers install providers.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const consumers = [
    { name: 'react18', source: 'react', packages: ['react@18.3.1', '@types/react@18.3.33'] },
    { name: 'react19', source: 'react', packages: ['react@19.3.1', '@types/react@19.3.4'] },
    { name: 'preact', source: 'preact', packages: ['preact@11.3.0'] },
    { name: 'hono', source: 'hono/jsx', packages: ['hono@5.0.5'] }
];

const temporary = mkdtempSync(join(tmpdir(), 'lume-jsx-coexist-'));
const offline = process.argv.includes('--offline') ? ['--offline'] : [];
const compiler = process.env.TYPESCRIPT_VERSION || '5.9.3';
try {
    const [{ filename }] = JSON.parse(execFileSync('npm', [
        'pack', '--ignore-scripts', '--json', '--pack-destination', temporary
    ], { encoding: 'utf8' }));
    for (const { name, source, packages } of consumers) {
        const cwd = join(temporary, name);
        mkdirSync(cwd);
        const write = (file, body) => writeFileSync(join(cwd, file), body);
        const run = (command, args) => execFileSync(command, args, { cwd, stdio: 'inherit' });
        write('package.json', JSON.stringify({ name: 'check-' + name, private: true, type: 'module' }));
        run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund',
            '--save-exact', ...offline, join(temporary, filename), 'typescript@' + compiler, ...packages]);

        // A provider-only control must compile before importing lume-ssr.
        write('provider.tsx', `/** @jsxImportSource ${source} */
export const view = <div id="provider">Other provider</div>;
`);
        write('global-control.ts', `// @ts-expect-error An unknown tag is not declared globally by the provider.
export type GlobalTag = JSX.IntrinsicElements['unregistered-test-tag'];
`);
        write('plain.ts', `import { h, renderToString } from 'lume-ssr';
export const html = renderToString(h('div', null, 'A & B'));
`);
        write('global-with-renderer.ts', `import { h } from 'lume-ssr';
export const rendered = h('div', null, 'Hello');
// @ts-expect-error Importing h must not introduce an unrestricted global JSX tag index.
export type GlobalTag = JSX.IntrinsicElements['unregistered-test-tag'];
`);
        write('lume.tsx', `/** @jsxImportSource lume-ssr */
import { h, renderToString } from 'lume-ssr';
const Label = ({ title }: { title: string }) => h('label', null, title);
const labels = Object.freeze([<Label title="Lume"/>, Promise.resolve("Tea & coffee")] as const);
export const html = renderToString(<section>{labels}</section>);
`);
        write('classic.tsx', `/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
import { h, Fragment } from 'lume-ssr/jsx';
import { renderToString } from 'lume-ssr/render';
const Label = ({ title }: { title: string }) => h('label', null, title);
const labels = Object.freeze([<Label title="Classic"/>, "Tea & coffee"] as const);
export const html = renderToString(<>{labels}<custom-element data-ok={true}/></>);
`);
        write('alias.tsx', `/** @jsxRuntime classic */
/** @jsx create */
/** @jsxFrag F */
import { h as create, Fragment as F, renderToString } from 'lume-ssr';
export const html = renderToString(<><custom-element data-ok={true}/></>);
`);
        write('migration.ts', `import { h } from 'lume-ssr/jsx';
import type { Element } from 'lume-ssr';
import type { JSX as LumeJSX } from 'lume-ssr/jsx-runtime';
const element: Element = h('span', null, 'Lume');
const classic: h.JSX.Element = element;
export const automatic: LumeJSX.Element = classic;
`);
        if (source === 'react') {
            write('react-strict.tsx', `/** @jsxImportSource react */
import { h } from 'lume-ssr';
export const html = h('p', null, 'Plain renderer');
// @ts-expect-error Renderer's permissive tag declarations must not leak into React's JSX types.
export const invalid = <not-a-react-tag />;
`);
        }

        for (const [module, moduleResolution] of [['NodeNext', 'NodeNext'], ['ESNext', 'Bundler']]) {
            for (const jsx of ['react-jsx', 'react-jsxdev']) {
                const compile = (files, mode = jsx) => {
                    write('tsconfig.json', JSON.stringify({
                        compilerOptions: {
                            strict: true, noEmit: true, skipLibCheck: false,
                            target: 'ES2022', lib: ['ES2022', 'DOM', 'DOM.Iterable'],
                            jsx: mode, ...(mode === 'react' ? {} : { jsxImportSource: source }), module, moduleResolution
                        },
                        files
                    }));
                    run(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json']);
                };
                compile(['provider.tsx', 'global-control.ts']);
                compile(['provider.tsx', 'plain.ts', 'global-with-renderer.ts']);
                const mixed = ['provider.tsx', 'lume.tsx', 'migration.ts',
                    'global-with-renderer.ts', ...(source === 'react' ? ['react-strict.tsx'] : [])];
                if (compiler === '5.4.5') {
                    // TS5.4's mixed per-file classic pragma selects the global
                    // automatic provider's JSX namespace. Use a separate classic
                    // config; retain the historical mixed-file gate below for TS5.9.
                    compile(mixed);
                    compile(['classic.tsx', 'alias.tsx', 'migration.ts', 'global-with-renderer.ts'], 'react');
                    console.log(name, moduleResolution, jsx, 'provider-only, plain import, scoped automatic and separate classic passed');
                } else {
                    compile([...mixed, 'classic.tsx', 'alias.tsx']);
                    console.log(name, moduleResolution, jsx, 'provider-only, plain import and mixed JSX passed');
                }
            }
        }
    }
} finally {
    rmSync(temporary, { recursive: true, force: true });
}
