# Build a small documentation site

Turn three Markdown files into complete HTML pages with shared navigation,
unique heading anchors, metadata and a stylesheet. Visitors do not need
JavaScript. The Markdown tools run only during the build; Lume-SSR has no
new dependencies and does not require Lume.js.

## Run locally

From the repository root (Node 18 or later):

```sh
tarball="$(pwd)/$(npm pack --silent)"
cd examples/static-docs
npm ci --ignore-scripts
npm install --no-save --package-lock=false --ignore-scripts --offline "$tarball"
npm run build
```

The first install fetches locked example tools. The second installs the
package you just packed, not the older npm release. To view the site, run a
local static file server from the example directory:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open http://127.0.0.1:8000/. For a site mounted at a subpath, build into that
subdirectory and serve its parent:

```sh
npm run build -- dist/project/docs /project/docs
```

Now open http://127.0.0.1:8000/project/docs/. Use a clean output directory
when changing your site or mount path; the example does not remove old
output files.

## How it works

- `content/` holds ordinary Markdown, CSS and a sample SVG.
- `build-site.mjs` defines three pages, parses Markdown, creates heading IDs,
  sanitizes the HTML tree, and verifies local link and image targets before
  writing pages. Links such as `../index.md#start-here` become links to the
  correct output URL; repeated headings get distinct IDs.
- `view.tsx` contains a typed page layout and navigation component. Page
  titles and descriptions are ordinary escaped values. `renderDocument()`
  supplies the default charset and viewport tags and the full HTML shell. The optional
  attribute maps set the document direction, theme hook and body class.
  The sanitized Markdown HTML is the only string passed to `raw()`.

The Markdown conversion uses
[remark-rehype](https://github.com/remarkjs/remark-rehype),
[rehype-slug](https://github.com/rehypejs/rehype-slug) and
[rehype-sanitize](https://github.com/rehypejs/rehype-sanitize). Embedded raw
HTML is disabled. The sanitizer prefixes heading IDs with `user-content-`
to avoid collisions with DOM names; the build rewrites fragment links to
these IDs. It accepts local Markdown filenames and known assets, plus
absolute HTTP(S) URLs with a lowercase scheme and a host (such as `https://example.com/`) or mail links. It rejects broken local links, missing
anchors, unsafe schemes, ambiguous URLs such as `https:example.com`,
protocol-relative URLs, and external images.
External links are not fetched or checked for availability. The example
assumes the CSS, SVG, manifest and template code are trusted; it is not a
sandbox for uploaded assets, plugins or arbitrary untrusted code.

## Verify

```sh
npm run verify
npm run browser -- /path/to/chromium
```

The first command compiles the typed layout and checks both output paths,
escaped code and metadata, repeated headings and rejected URLs. The browser
test launches Chromium with JavaScript disabled and a restrictive content
security policy, serves the generated pages on loopback, checks navigation,
anchors, local images and a 360px viewport. No deployment is required.

## What belongs in the renderer?

A plain template string can generate this site too. You would still need
Markdown parsing, sanitization, path rules, and link validation; neither
Lume-SSR nor a native string template provides those on its own. With
Lume-SSR, the layout and navigation are typed components and ordinary text
and attributes are escaped consistently. A template string needs its own
escaping discipline. We did not time or benchmark them against each other.

This example stops at a small static site. It is not a documentation
framework: no theme API, search, frontmatter, automatic discovery, version
routing, or plugins. Those are responsibilities for a separate project
such as Lume Docs. No additional renderer API was needed for this workflow.
