# Review a 0.x milestone

A version tag identifies a reviewed commit. It does not merge the branch, publish to npm, create a GitHub Release or deploy the site.

1. Choose a **patch** for a compatible fix or a change to shipped guidance. Choose a **minor** for a new public capability. Describe incompatible changes and their migration explicitly. Keep the major at zero. Research or CI alone does not need a version.
2. Update the package, lockfile, changelog and site version together. Use `npm version patch --no-git-tag-version` if appropriate; never create a tag as a side effect of the bump.
3. Run the [commit checks](COMMIT_CHECKLIST.md). Check supported Node versions, packed TypeScript consumers, Bun/Deno examples, and the docs site at both mounts. Verify `npm pack --dry-run`: no runtime dependency, private evidence, screenshots of development work, or build output in the package.
4. Add a short record under [evidence/releases](../evidence/releases/README.md): what changed, why, what you ruled out, the commands and results, and anything you could not verify. Keep screenshots or raw receipts there when useful.
5. Get an independent review of the exact branch commit. Fix findings and rerun affected checks. Verify the name is unused in the remote tags and that no tag-triggered workflow will publish or deploy.
6. Tag only the reviewed SHA. Never move an existing tag. Tagging is not permission to promote: the maintainer chooses whether and when to merge, ship or publish a particular milestone.

Use the [release note outline](RELEASE_TEMPLATE.md) when a version is selected for release.

## Prepare and release by hand

Follow [the release and local verification guide](RELEASE_GUIDE.md). Pushes, tags and GitHub Release events do not publish to npm or deploy Pages. Both workflows run only on manual dispatch, with the write action unchecked by default. They require the reviewed 0.x tag, exact current main SHA and successful CI for that SHA.

The npm workflow publishes only to `next`, with an exact reviewed archive digest and trusted publishing. The historical `latest` tag is not promoted by this process. The Pages workflow builds a project-site artifact and deploys only when the maintainer explicitly selects deployment. The owner must configure and verify npm and Pages permissions before actual use.
