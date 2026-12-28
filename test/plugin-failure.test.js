import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('plugin failure observes original and returned intermediate children once', () => {
    const script = fileURLToPath(new URL('../scripts/consumer/plugin-failure.mjs', import.meta.url));
    const source = new URL('../src/index.js', import.meta.url).href;
    const run = spawnSync(process.execPath, ['--unhandled-rejections=strict', script, source], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr + run.stdout);
    assert.equal(JSON.parse(run.stdout).receipts.length, 10);
});
