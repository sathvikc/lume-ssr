import { readFile, mkdir, writeFile, copyFile } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import rehypeSlug from 'rehype-slug';
import rehypeSanitize from 'rehype-sanitize';
import rehypeStringify from 'rehype-stringify';
import { visit } from 'unist-util-visit';
import { renderPage } from './build/view.js';

const here = dirname(fileURLToPath(import.meta.url));
export const pages = [
    { source: '/index.md', route: '/', title: 'Overview & goals', description: 'Read the guide & learn the layout.' },
    { source: '/guide/setup.md', route: '/guide/setup/', title: 'Setup', description: 'Install and build.' },
    { source: '/reference.md', route: '/reference/', title: 'Reference', description: 'Links, headings and text.' }
];
const assets = ['/assets/site.css', '/assets/pages.svg'];
const origin = 'https://docs.example.invalid';
const parser = unified().use(remarkParse).use(remarkRehype)
    .use(rehypeSlug).use(rehypeSanitize);
const stringify = unified().use(rehypeStringify);

function normalizeBase(base) {
    if (base === '/') return '';
    if (base === '' || /^(?:\/[a-zA-Z0-9_-]+)+$/.test(base)) return base;
    throw new Error('Base must be / or a path like /project/docs (no trailing slash)');
}

export async function prepareSite({ base = '/', read = source => readFile(here + '/content' + source, 'utf8') } = {}) {
    base = normalizeBase(base);
    const parsed = new Map();
    for (const page of pages) {
        const tree = await parser.run(parser.parse(await read(page.source)));
        const ids = new Set();
        visit(tree, 'element', node => {
            if (typeof node.properties.id === 'string') ids.add(node.properties.id);
        });
        parsed.set(page.source, { page, tree, ids });
    }

    const files = new Map(pages.map(page => [page.source, page.route]));
    for (const asset of assets) files.set(asset, asset);

    function rewrite(value, page, image) {
        const fail = () => { throw new Error('Broken or unsafe URL in ' + page.source + ': ' + String(value)); };
        // The sanitizer removes unsafe URL attributes; a missing URL is
        // an authoring error here. Do not silently publish a broken link.
        if (typeof value !== 'string' || !value || /[\\\u0000-\u0020]/.test(value) || value.startsWith('//')) fail();
        // A scheme alone is not an absolute HTTP URL: browsers resolve
        // https:foo against an HTTPS page. Require an explicit authority.
        if (/^[a-z][a-z\d+.-]*:/i.test(value)) {
            if (image) fail();
            let absolute;
            try { absolute = new URL(value); } catch { fail(); }
            if (/^https?:\/\/[^/?#]/i.test(value) &&
                ['https:', 'http:'].includes(absolute.protocol) && absolute.hostname) return absolute.href;
            if (absolute.protocol === 'mailto:') return absolute.href;
            fail();
        }
        let url;
        try { url = new URL(value, origin + page.source); } catch { fail(); }
        if (url.origin !== origin || url.search || /%2f|%5c/i.test(url.pathname)) fail();
        let source, fragment;
        try {
            source = decodeURIComponent(url.pathname);
            fragment = decodeURIComponent(url.hash.slice(1));
        } catch { fail(); }
        const route = files.get(source);
        if (!route) fail();
        if (image && !assets.includes(source)) fail();
        if (fragment) {
            const id = 'user-content-' + fragment;
            if (!parsed.get(source)?.ids.has(id)) fail();
            return base + route + '#' + encodeURIComponent(id);
        }
        return base + route;
    }

    for (const { tree, page } of parsed.values()) {
        visit(tree, 'element', node => {
            if (node.tagName === 'a') node.properties.href = rewrite(node.properties.href, page, false);
            if (node.tagName === 'img') node.properties.src = rewrite(node.properties.src, page, true);
        });
    }
    return Promise.all([...parsed.values()].map(async ({ page, tree }) => ({
        route: page.route,
        html: await renderPage({ page, pages, base, html: stringify.stringify(tree) })
    })));
}

export async function buildSite(output, base = '/') {
    // Validate all links before writing any new pages.
    const rendered = await prepareSite({ base });
    for (const { route, html } of rendered) {
        const destination = join(output, route, 'index.html');
        await mkdir(dirname(destination), { recursive: true });
        await writeFile(destination, html);
    }
    for (const asset of assets) {
        const destination = join(output, asset);
        await mkdir(dirname(destination), { recursive: true });
        await copyFile(here + '/content' + asset, destination);
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    await buildSite(resolve(process.argv[2] || 'dist'), process.argv[3]);
}
