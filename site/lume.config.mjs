import { readFileSync } from 'node:fs';

// This site uses the external Lume Docs CLI. No dependency on it at runtime.
const repo = 'https://github.com/sathvikc/lume-ssr';
const branch = 'evolution/standalone-ssr';
// Pin the external examples and design links, not editable local doc content.
const releaseRef = process.env.LUME_SSR_SOURCE_REF;
if (releaseRef && !/^[a-f0-9]{40}$/.test(releaseRef)) throw Error('Expected full source commit SHA');
const reference = releaseRef ?? '02c0cdad13310d28bd1839f35b629c7554a4e038';
const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version;
const base = process.env.LUME_DOCS_BASE ?? '/';
const siteUrl = process.env.LUME_DOCS_SITE_URL;
const shared = new Set(['CHANGELOG.md', 'docs/api-reference.md', 'docs/api-elements.md', 'docs/api-rendering.md',
    'docs/api-streams.md', 'docs/api-utilities.md', 'docs/client-hydration.md', 'docs/extending.md', 'docs/portability.md']);

export default {
    title: 'Lume SSR',
    source: 'generated-content',
    outDir: 'dist-docs',
    base,
    ...(siteUrl ? { siteUrl, sitemap: true } : {}),
    frontmatter: true,
    search: 'body',
    githubSource: {
        repository: 'sathvikc/lume-ssr',
        commit: reference,
        refs: [branch, 'main', reference],
        externalFiles: [
            'SECURITY.md', 'bench/README.md', 'bench/mixed/README.md', 'bench/app-adoption/README.md', 'bench/sequence/README.md', 'bench/sequence-unicode/README.md', 'bench/concurrent/README.md', 'docs/design/EVOLUTION.md',
            'examples/standalone.mjs', 'examples/static-docs/README.md',
            'examples/external-svg-sprite/README.md', 'examples/machine-form-values/README.md', 'examples/native-locale/README.md', 'examples/independent-summary/README.md',
            'examples/inventory/README.md', 'examples/public-cache/README.md', 'examples/node-cookie-bridge/README.md', 'examples/native-forms/README.md', 'examples/multipart-preview/README.md', 'examples/sqlite-list/README.md',
            'examples/shadow-dom/README.md', 'examples/edge-worker/README.md', 'examples/foreign-content/README.md',
            'examples/dialog-review/README.md', 'examples/srcdoc-report/README.md',
            'examples/ordered-report/README.md', 'examples/ordered-window/README.md', 'examples/ordered-compression/README.md', 'examples/native-sequence/README.md', 'examples/http2/README.md', 'examples/selective-enhancement/README.md',
            'examples/fetch-hono/README.md', 'examples/express-http/README.md',
            'examples/express-http/proxy.md', 'examples/screenshots/README.md', 'examples/fastify-http/README.md', 'examples/tenant-composition/README.md', 'examples/external-csp/README.md', 'examples/trusted-types/README.md'
        ],
        localRoutes: { 'README.md': '/' }
    },
    theme: {
        brand: 'Lume SSR',
        css: 'theme.css',
        sourceLink: false,
        announcement: 'Standalone · ' + version + ' · 0.x line',
        links: [
            { text: 'Quick start', href: '/quickstart/' },
            { text: 'API', href: '/docs/api-reference/' },
            { text: 'Examples', href: '/examples/' },
            { text: 'GitHub', href: repo }
        ],
        footer: 'Lume SSR · MIT licensed · Built with Lume Docs',
        pageLinks({ file }) {
            const source = shared.has(file) ? file : 'site/content/' + file;
            return [{ text: 'View page source', href: repo + '/blob/' + (releaseRef ?? branch) + '/' + source }];
        }
    },
    navigation: [
        { title: 'Start here', pages: [
            { file: 'index.md', title: 'Overview' },
            { file: 'quickstart.md', title: 'Quick start' },
            { file: 'rendering.md', title: 'Rendering HTML' },
            { file: 'safety.md', title: 'Safety and errors' }
        ] },
        { title: 'Build an application', pages: [
            { file: 'examples.md', title: 'Examples' },
            { file: 'docs/portability.md', title: 'Runtime portability' },
            { file: 'docs/client-hydration.md', title: 'Browser behavior (optional)' },
            { file: 'docs/extending.md', title: 'Plugins and integration' }
        ] },
        { title: 'Reference', pages: [
            { title: 'API reference', pages: [
                { file: 'docs/api-reference.md', title: 'Overview' },
                { file: 'docs/api-elements.md', title: 'Elements and JSX' },
                { file: 'docs/api-rendering.md', title: 'Rendering documents' },
                { file: 'docs/api-streams.md', title: 'Streams and Fetch' },
                { file: 'docs/api-utilities.md', title: 'Plugins and utilities' }
            ] },
            { file: 'faq.md', title: 'FAQ' },
            { file: 'CHANGELOG.md', title: 'Release history' }
        ] }
    ]
};
