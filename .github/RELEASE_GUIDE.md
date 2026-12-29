# Verify and release Lume SSR

Use Node 24.24.0 and npm (the local reference used npm 11.21.3), Git and Python 3. Node 18 remains supported for consumers. This is the 0.x standalone line; npm's historic 1.0.0 is a different package version. None of the following local checks publish, deploy or require credentials.

## Review a clean checkout

Clone the release review branch and check the exact commit against the reviewed SHA in the handoff:

```sh
umask 022
git clone --branch review/ssr-final-audit-20261229 --single-branch https://github.com/sathvikc/lume-ssr.git
cd lume-ssr
git rev-parse HEAD
npm ci
npm test
npm run validate
node examples/standalone.mjs
npm pack --dry-run --ignore-scripts
archive_dir="$(mktemp -d)"
npm pack --ignore-scripts --pack-destination "$archive_dir"
shasum -a 256 "$archive_dir"/lume-ssr-0.13.2.tgz
```

Compare the actual archive hash and file list with the version's [evidence](../evidence/releases/0.13.2.md). The guide uses the candidate's current review branch; after the maintainer selects a release, use its exact merged main commit instead. For more runnable demos, see [examples](../site/content/examples.md); native page transitions use the installed package, while the standalone demo needs no dependencies.

To verify Bun and Deno integrations on the prepared package, use the [portability instructions](../docs/portability.md) with the tested runtimes. CI runs core tests across Node 18, 20, 22 and 24, coverage, package, portability and the site.

## Preview the website

From the same checkout (no Pages setup is needed):

```sh
tools="$(mktemp -d)"
git clone https://github.com/sathvikc/lume-docs.git "$tools/generator"
git -C "$tools/generator" checkout --detach fa6f21fd145243938b00dc42a1e9a33649527500
npm ci --prefix "$tools/generator" --ignore-scripts --no-audit --no-fund
generator="$tools/generator/src/cli.js"
export LUME_SSR_SOURCE_REF="$(git rev-parse HEAD)"
node site/prepare.mjs
cd site
LUME_DOCS_BASE=/ node "$generator" check --all-links
LUME_DOCS_BASE=/ node "$generator" build
python3 verify.py / "$generator"
LUME_DOCS_BASE=/ node "$generator" preview
```

Open http://127.0.0.1:4173/. Stop preview with Ctrl+C, then test the actual project mount:

```sh
export LUME_DOCS_BASE=/lume-ssr/
export LUME_DOCS_SITE_URL=https://sathvikc.github.io/lume-ssr/
node "$generator" check --all-links
node "$generator" build
python3 verify.py /lume-ssr/ "$generator"
node "$generator" preview
```

Open http://127.0.0.1:4173/lume-ssr/. The generator is pinned to its tested commit and the source links use the checked-out SSR SHA. The subpath build includes the canonical URL and sitemap for the planned GitHub Pages project URL. Change these settings deliberately if using a custom domain. Building locally does not make the site live.

## Maintainer-only actions, after review

1. Choose the reviewed commit, merge it to main and wait for successful main CI at the exact SHA. Review the new main SHA if the merge creates a different commit. Verify there is no existing version tag before creating the immutable tag for that exact commit. Follow the [release checklist](RELEASE_CHECKLIST.md); tagging, writing a GitHub Release and publishing are separate decisions.
2. In GitHub Actions, select **Prepare or publish npm next**, run from main, and enter `v0.13.2` and the exact reviewed main SHA. Keep **Publish to npm next** unchecked. The workflow reads the live main ref from GitHub, checks the tag and latest main-push CI at that SHA, and checks that the version is unused. It then validates and uploads the archive. Both workflows repeat the live ref check in the privileged job after any approval wait. Compare the printed digest with the reviewed archive. Do not continue if they differ.
3. To actually publish later, the owner must configure npm trusted publishing for repository `sathvikc/lume-ssr`, workflow `publish.yml` and environment `npm-publish`; restrict the environment to the intended main branch and review permissions. No token fallback is built in. Use the [npm trusted publishing guide](https://docs.npmjs.com/trusted-publishers/). Then separately dispatch the same workflow with the exact tag, SHA and reviewed archive digest, checking **Publish to npm next**. Only that job obtains OIDC write permission. Its archive is rechecked and it publishes explicitly to `next`, not `latest`.
4. For documentation, select **Prepare or deploy documentation**, run from main, enter the same tag and SHA, and leave **Deploy to GitHub Pages** unchecked. Review the uploaded project-site build. For actual deployment later, the owner must first configure the Pages source to GitHub Actions and verify the standard project URL and `github-pages` environment (see [GitHub's custom workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)). Then manually dispatch with deployment checked. The deploy job verifies the tag/CI and configured URL again, and deploys the tested Pages artifact.

The registry was checked during preparation: `latest` is 1.0.0 and 0.13.2 is available to publish. The new package sets `publishConfig.tag` to `next` as an additional default safeguard. Registry availability, trusted publisher configuration and Pages settings can change; permissions and actual publication/deployment have not been verified. Never overwrite or automatically promote the historical `latest` tag. The owner decides any future migration separately.
