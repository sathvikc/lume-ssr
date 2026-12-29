import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const repository = 'sathvikc/lume-ssr';
const packageName = 'lume-ssr';
const shaPattern = /^[a-f0-9]{40}$/;
const tagPattern = /^v0\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function validateIdentity({ repo, ref, sha, expectedSha, tag, checkout, main, tagCommit, manifest }) {
    assert.equal(repo, repository, 'Run from the original repository');
    assert.equal(ref, 'refs/heads/main', 'Dispatch from main');
    assert.match(expectedSha, shaPattern, 'Supply the full reviewed commit SHA');
    assert.match(tag, tagPattern, 'Supply an exact 0.x.y version tag');
    assert.equal(sha, expectedSha, 'Dispatch commit does not match reviewed SHA');
    assert.equal(checkout, sha, 'Checkout does not match dispatch commit');
    assert.equal(main, sha, 'Remote main advanced; review and dispatch again');
    assert.equal(tagCommit, sha, 'Tag does not point to the reviewed commit');
    assert.equal(manifest.name, packageName, 'Unexpected package name');
    assert.equal('v' + manifest.version, tag, 'Tag and package versions differ');
    assert.equal(manifest.publishConfig?.tag, 'next', 'Historical latest must not be changed');
    assert.equal(manifest.publishConfig?.registry, 'https://registry.npmjs.org/');
    assert.equal(manifest.publishConfig?.access, 'public');
}

export function requireGreenCI(runs, sha) {
    const matching = runs.filter(run => run.head_sha === sha &&
        run.head_branch === 'main' && run.event === 'push');
    matching.sort((a, b) => b.run_number - a.run_number);
    const [latest] = matching;
    assert.ok(latest && latest.status === 'completed' && latest.conclusion === 'success',
        'Latest CI push for this exact main commit must be successful');
    return latest.id;
}

export function verifyRegistry(packument, version) {
    assert.equal(packument.name, packageName, 'Unexpected registry response');
    assert.ok(packument.versions && packument['dist-tags']?.latest, 'Missing registry metadata');
    assert.ok(!Object.hasOwn(packument.versions, version), 'This version is already published');
    return packument['dist-tags'];
}

export function verifyDigest(actual, expected, publish) {
    assert.match(actual, /^[a-f0-9]{64}$/, 'Expected SHA-256 digest');
    if (publish || expected) {
        assert.match(expected, /^[a-f0-9]{64}$/, 'Supply the reviewed archive SHA-256');
        assert.equal(actual, expected, 'Packed archive differs from reviewed artifact');
    }
}

async function json(url, headers) {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
    assert.ok(response.ok, 'Metadata request failed: ' + response.status);
    return response.json();
}

async function main() {
    const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
    if (process.argv[2] === '--registry') {
        const tags = verifyRegistry(await json('https://registry.npmjs.org/lume-ssr',
            { accept: 'application/vnd.npm.install-v1+json' }), manifest.version);
        console.log('Version available; current dist-tags:', JSON.stringify(tags));
        return;
    }
    if (process.argv[2] === '--digest') {
        verifyDigest(process.argv[3], process.env.EXPECTED_HASH ?? '', process.env.PUBLISH === 'true');
        return;
    }
    const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
    console.log('Verified reviewed tag, main SHA and CI run', await verifyDispatch(process.env, manifest, git));
}

/** Check the reviewed dispatch against Git and read-only GitHub metadata. */
export async function verifyDispatch(env, manifest, git, request = json) {
    assert.equal(env.GITHUB_EVENT_NAME, 'workflow_dispatch', 'Only manual dispatch is allowed');
    assert.equal(env.GITHUB_REPOSITORY, repository);
    assert.equal(env.GITHUB_REF, 'refs/heads/main');
    assert.match(env.RELEASE_TAG ?? '', tagPattern);
    assert.match(env.REVIEWED_SHA ?? '', shaPattern);
    assert.ok(env.GH_TOKEN, 'Read-only GitHub metadata token required');
    const headers = { authorization: 'Bearer ' + env.GH_TOKEN, accept: 'application/vnd.github+json' };
    const api = 'https://api.github.com/repos/' + repository;
    // actions/checkout can reset origin/main to the dispatch SHA after main moves.
    const main = await request(api + '/git/ref/heads/main', headers);
    assert.equal(main.ref, 'refs/heads/main');
    assert.equal(main.object?.type, 'commit');
    validateIdentity({
        repo: env.GITHUB_REPOSITORY, ref: env.GITHUB_REF, sha: env.GITHUB_SHA,
        expectedSha: env.REVIEWED_SHA, tag: env.RELEASE_TAG,
        checkout: git('rev-parse', 'HEAD'), main: main.object.sha,
        tagCommit: git('rev-parse', 'refs/tags/' + env.RELEASE_TAG + '^{commit}'), manifest
    });
    const query = new URLSearchParams({ branch: 'main', event: 'push',
        head_sha: env.GITHUB_SHA, per_page: '100' });
    const { workflow_runs: runs } = await request(
        api + '/actions/workflows/ci.yml/runs?' + query, headers
    );
    return requireGreenCI(runs, env.GITHUB_SHA);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    await main();
}
