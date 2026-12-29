import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyDispatch, validateIdentity, requireGreenCI, verifyRegistry, verifyDigest } from '../scripts/release-gate.mjs';

const sha = 'a'.repeat(40);
const other = 'b'.repeat(40);
const manifest = { name: 'lume-ssr', version: '0.13.1',
    publishConfig: { tag: 'next', registry: 'https://registry.npmjs.org/', access: 'public' } };
const good = { repo: 'sathvikc/lume-ssr', ref: 'refs/heads/main', sha, expectedSha: sha,
    tag: 'v0.13.1', checkout: sha, main: sha, tagCommit: sha, manifest };

test('release requires exact reviewed main, tag and safe package metadata', () => {
    assert.doesNotThrow(() => validateIdentity(good));
    for (const change of [
        { repo: 'fork/lume-ssr' }, { ref: 'refs/heads/evolution/standalone-ssr' },
        { expectedSha: 'aaaaaaaa' }, { sha: other }, { checkout: other }, { main: other },
        { tagCommit: other }, { tag: 'v1.0.0' }, { tag: 'v0.13.01' }, { tag: 'v0.13.2' },
        { manifest: { ...manifest, name: 'other' } },
        { manifest: { ...manifest, publishConfig: { ...manifest.publishConfig, tag: 'latest' } } },
        { manifest: { ...manifest, publishConfig: { ...manifest.publishConfig, registry: 'https://other.test/' } } },
        { manifest: { ...manifest, publishConfig: { ...manifest.publishConfig, access: 'restricted' } } }
    ]) assert.throws(() => validateIdentity({ ...good, ...change }));
});

test('release requires latest completed successful main push CI for exact SHA', () => {
    const run = { id: 11, run_number: 1, head_sha: sha, head_branch: 'main', event: 'push',
        status: 'completed', conclusion: 'success' };
    assert.equal(requireGreenCI([run], sha), 11);
    for (const change of [{ head_sha: other }, { head_branch: 'evolution/standalone-ssr' },
        { event: 'pull_request' }, { conclusion: 'failure' }, { status: 'in_progress' }])
        assert.throws(() => requireGreenCI([{ ...run, ...change }], sha));
    assert.throws(() => requireGreenCI([run, { ...run, id: 12, run_number: 2, conclusion: 'failure' }], sha));
    assert.throws(() => requireGreenCI([], sha));
});

test('existing package version and malformed registry metadata are rejected', () => {
    const data = { name: 'lume-ssr', versions: { '1.0.0': {} }, 'dist-tags': { latest: '1.0.0' } };
    assert.deepEqual(verifyRegistry(data, '0.13.1'), { latest: '1.0.0' });
    assert.throws(() => verifyRegistry(data, '1.0.0'));
    assert.throws(() => verifyRegistry({}, '0.13.1'));
    assert.throws(() => verifyRegistry({ name: 'lume-ssr' }, '0.13.1'));
});

test('publication requires exact archive digest; dry run can show digest first', () => {
    const digest = 'a'.repeat(64);
    assert.doesNotThrow(() => verifyDigest(digest, '', false));
    assert.doesNotThrow(() => verifyDigest(digest, digest, true));
    assert.throws(() => verifyDigest(digest, '', true));
    assert.throws(() => verifyDigest(digest, 'b'.repeat(64), false));
    assert.throws(() => verifyDigest('bad', '', false));
});

test('manual release checks live main even when checkout reset origin/main to the dispatch SHA', async () => {
    const env = {
        GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REPOSITORY: good.repo, GITHUB_REF: good.ref,
        GITHUB_SHA: sha, RELEASE_TAG: good.tag, REVIEWED_SHA: sha, GH_TOKEN: 'fixture'
    };
    // HEAD, the local tracking ref and the reviewed tag all agree.
    const git = () => sha;
    const run = { id: 42, run_number: 1, head_sha: sha, head_branch: 'main', event: 'push',
        status: 'completed', conclusion: 'success' };
    const check = ref => verifyDispatch(env, manifest, git, async (url, headers) => {
        assert.equal(headers.authorization, 'Bearer fixture');
        if (url === 'https://api.github.com/repos/sathvikc/lume-ssr/git/ref/heads/main') return ref;
        assert.match(url, /\/actions\/workflows\/ci.yml\/runs\?/);
        return { workflow_runs: [run] };
    });
    const live = { ref: good.ref, object: { type: 'commit', sha } };
    await assert.rejects(check({ ...live, object: { type: 'commit', sha: other } }), /Remote main advanced/);
    await assert.rejects(check({ ...live, ref: 'refs/heads/other' }));
    await assert.rejects(check({ ...live, object: { type: 'tag', sha } }));
    await assert.rejects(check({}));
    assert.equal(await check(live), 42);
});
