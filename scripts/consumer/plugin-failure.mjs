import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const later = () => new Promise(resolve => setImmediate(resolve));

function rejectedChild(message) {
    return Promise.reject(Error(message));
}

const cases = {
    'initial-invalid-final-tag'({ h, use }) {
        use({ name: 'a', element: () => ({ tag: 'not a tag', children: ['second'] }) });
        assert.throws(() => h('span', null, rejectedChild('initial rejected')), /Invalid tag name/);
    },
    'intermediate-hook-throw'({ h, use }) {
        use({ name: 'a', element: () => ({ children: [rejectedChild('intermediate rejected')] }) });
        const primary = Error('plugin failed');
        use({ name: 'b', element() { throw primary; } });
        assert.throws(() => h('span', null, 'initial'), error => error === primary);
    },
    'intermediate-removed-then-throw'({ h, use }) {
        use({ name: 'a', element: () => ({ children: [rejectedChild('first replacement rejected')] }) });
        use({ name: 'b', element: () => ({ children: ['second'] }) });
        const primary = Error('plugin failed');
        use({ name: 'c', element() { throw primary; } });
        assert.throws(() => h('span', null, 'initial'), error => error === primary);
    },
    'intermediate-result-getter'({ h, use }) {
        const primary = Error('plugin result getter failed');
        use({ name: 'a', element: () => ({ children: [rejectedChild('intermediate rejected')] }) });
        use({ name: 'b', element: () => ({ get props() { throw primary; } }) });
        assert.throws(() => h('span', null, 'initial'), error => error === primary);
    },
    'previous-attribute-getter'({ h, use }) {
        const primary = Error('attribute failed');
        use({ name: 'a', element: () => ({ children: [rejectedChild('previous rejected')] }) });
        use({
            name: 'b',
            element: () => ({ children: ['final'], props: { get title() { throw primary; } } })
        });
        assert.throws(() => h('span', null, 'initial'), error => error === primary);
    },
    'final-attribute-getter'({ h, use }) {
        const primary = Error('attribute failed');
        use({
            name: 'a',
            element: () => ({
                children: [rejectedChild('final rejected')],
                props: { get title() { throw primary; } }
            })
        });
        assert.throws(() => h('span', null, 'initial'), error => error === primary);
    },
    'original-hook-throw'({ h, use }) {
        const primary = Error('plugin failed');
        use({ name: 'b', element() { throw primary; } });
        assert.throws(() => h('span', null, rejectedChild('original rejected')), error => error === primary);
    },
    async 'success-retained-promise'({ h, use }) {
        let species = 0, calls = 0;
        class Tracked extends Promise {
            static get [Symbol.species]() { species++; return Promise; }
        }
        const child = new Tracked(resolve => resolve('<ok>'));
        use({
            name: 'a',
            element(_tag, _props, children) {
                calls++;
                return { get children() { calls++; return [children[0]]; } };
            }
        });
        assert.equal(String(await h('span', null, child)), '<span>&lt;ok&gt;</span>');
        assert.equal(species, 1);
        // One hook call and the existing two result property reads.
        assert.equal(calls, 3);
    },
    async 'failure-all-collections'({ h, use }) {
        let species = 0, reads = 0;
        const hookOrder = [];
        class Tracked extends Promise {
            static get [Symbol.species]() { species++; return Promise; }
        }
        const rejected = message => new Tracked((_, reject) => reject(Error(message)));
        const original = rejected('original');
        const middle = rejected('middle');
        const end = rejected('end');
        const lazy = { get then() { reads++; throw Error('unused then getter'); } };
        const nested = [middle, lazy];
        Object.defineProperty(nested, '2', { get() { reads++; throw Error('unused array getter'); } });
        Object.defineProperty(middle, 'then', { get() { reads++; throw Error('native then getter'); } });
        const primary = Error('plugin failed');
        use({
            name: 'a',
            element(_tag, _props, children) {
                hookOrder.push('a');
                return { children: [children[0], nested] };
            }
        });
        use({
            name: 'b',
            element(_tag, _props, children) {
                hookOrder.push('b');
                return { children: [children[0], middle, end] };
            }
        });
        use({ name: 'c', element() { hookOrder.push('c'); throw primary; } });
        assert.throws(() => h('span', null, [original]), error => error === primary);
        await later();
        assert.equal(species, 3);
        assert.equal(reads, 0);
        assert.deepEqual(hookOrder, ['a', 'b', 'c']);
        console.log('species 3; reads 0; hooks a,b,c');
    },
    async 'failure-shared-promise'({ h, use }) {
        let species = 0;
        class Tracked extends Promise {
            static get [Symbol.species]() { species++; return Promise; }
        }
        const child = new Tracked((_, reject) => reject(Error('shared rejected')));
        use({
            name: 'a',
            element(_tag, _props, children) {
                return { children: [children[0], children[0]] };
            }
        });
        use({
            name: 'b',
            element(_tag, _props, children) {
                return { children: [[children[0]], [children[1]]] };
            }
        });
        const primary = Error('plugin failed');
        use({ name: 'c', element() { throw primary; } });
        assert.throws(() => h('span', null, child), error => error === primary);
        await later();
        assert.equal(species, 1);
    }
};

const entry = process.argv[2] ?? 'lume-ssr';
const name = process.argv[3];
if (name && name !== '--observe') {
    await cases[name](await import(entry));
    await later();
    console.log('passed');
} else {
    const receipts = [];
    for (const key of Object.keys(cases)) {
        const result = spawnSync(process.execPath, [
            '--unhandled-rejections=strict', fileURLToPath(import.meta.url), entry, key
        ], { encoding: 'utf8', timeout: 5000 });
        receipts.push({
            id: key,
            status: result.status,
            stdout: result.stdout.trim(),
            error: result.stderr.split('\n').find(line => /^(Error|TypeError|AssertionError)/.test(line)) ?? ''
        });
    }
    console.log(JSON.stringify({ node: process.version, receipts }, null, 2));
    if (name !== '--observe') assert(receipts.every(result => result.status === 0), 'An isolated plugin failure case failed');
}
