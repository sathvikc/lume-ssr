# 0.13.1 release preparation

[Maintainer verification and release guide](../../../../.github/RELEASE_GUIDE.md). This follows the independently reviewed `5391f3451b88e06a63a1d11fb637d5748e0d04ec` (native CSS transition proof) with release operations and clear install guidance. It does not change the renderer, types, dependencies, version or any product behavior.

## Package

| Actual installed archive | Previous candidate | Release preparation |
| --- | ---: | ---: |
| Compressed tarball | 83,200 B | 83,381 B |
| Packaged files | 55 | 55 |
| Runtime and declarations | Identical | Identical |

The exact release-preparation archive SHA-256 is `1fec22fd19bd39b09affa3d8546dbe0d38c9be8e40a35fc237df6d4a3719dd2f`. Node 24.24.0, npm 11.21.3. Every archived member was compared with the prior candidate: only README.md and package.json differ. The [pack manifest](package.json) includes the exact per-file list and SHA-512 integrity; no release tooling, evidence or new dependency is packaged. The extra 181 compressed bytes are release guidance and metadata, not runtime.

The read-only npm registry check on Dec 29 returned `{"latest":"1.0.0"}`, with 0.13.1 absent. The new package sets the default publish tag to `next`, and the workflow publishes explicitly to `next` only. No dist-tags were changed. Homepage points to the repository, not an unverified live site.

## Verification

- Full `npm run validate` passed: 254 tests including four release gate test groups, all 13 shipped runtime modules at 100% statements, branches, functions and lines ([coverage](coverage.json), paths normalized to repository-relative).
- Built JSX examples and packed resources, exact installed ESM API and six typed exports, production/development/classic TSX with NodeNext and Bundler verified.
- Both manual workflows pass actionlint 1.7.7. Release guard tests reject wrong repository/branch/current main/tag/version, stale or failed CI, existing version, invalid registry metadata, missing/wrong archive digest. Local digest verification and `npm pack --dry-run` passed.
- Pinned Lume Docs generator `fa6f21fd145243938b00dc42a1e9a33649527500`: both root and planned project mounts passed 17 HTML files, 807 internal links/assets, 389 fragments each; 34 and 35 HTTP GET/HEAD byte checks and 404. The project mount uses its planned canonical URL and sitemap. The source-ref control was tested with the frozen parent SHA; the workflow supplies the exact reviewed dispatch SHA instead.
- Actual Chrome 156 with JavaScript disabled: version-specific install command, canonical URL and exact GitHub source link verified on [desktop](quickstart-desktop.png) and [mobile](quickstart-mobile.png). These are local previews, not live Pages screenshots.

## Decision and limits

The Lume.js reference uses published-release npm and automatic Pages workflows. Here the historical registry version requires an explicit separate release decision; both workflows are **manual only**, defaulting to prepare without writes. They refuse a dispatch outside the original repository's exact reviewed current main and 0.x tag, require green CI for that main SHA, and isolate the privileged npm publish and Pages deploy jobs from artifact preparation. An actual npm publish requires the reviewed digest. The Pages deployment checks the configured standard project URL before deploying.

No tag, GitHub Release, npm upload, dist-tag change, credential configuration or Pages deployment was performed. GitHub workflow runtime, npm trusted publisher configuration and Pages permissions are not yet verified. The owner must configure, review and dispatch actual operations after selecting and merging the exact candidate. See [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) and [GitHub custom Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
