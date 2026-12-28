import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const later = () => new Promise(resolve => setImmediate(resolve));
const cases = {
    async 'done-error'(renderSequence) {
        const primary = Error('done failed');
        let returns = 0;
        const reader = renderSequence(() => ({
            next() { return { get done() { throw primary; }, value: Promise.reject(Error('discarded value')) }; },
            return() { returns++; return { done: true }; }
        })).getReader();
        await assert.rejects(reader.read(), error => error === primary);
        await later(); assert.equal(returns, 1);
    },
    async 'next-call'(renderSequence) {
        let nexts = 0, returns = 0;
        const iterator = {
            next() { assert.equal(this, iterator); return ++nexts === 1 ? {done:false,value:'<tea>'} : {done:true}; },
            return() { returns++; return {done:true}; }
        };
        Object.defineProperty(iterator.next, 'call', { value: null });
        assert.equal(await new Response(renderSequence(() => iterator)).text(), '&lt;tea&gt;');
        assert.equal(nexts, 2); assert.equal(returns,0);
    },
    async 'done-proxy'(renderSequence) {
        let returns = 0;
        const result = new Proxy({done:true}, {
            getOwnPropertyDescriptor(target,key) {
                if (key === 'value') throw Error('descriptor trap');
                return Reflect.getOwnPropertyDescriptor(target,key);
            }
        });
        const reader = renderSequence(() => ({
            next() { return result; }, return() { returns++; return {done:true}; }
        })).getReader();
        assert.equal((await reader.read()).done,true);
        await later(); assert.equal(returns,0);
    },
    async 'done-abort'(renderSequence) {
        const abort = new AbortController(), primary = Error('abort during descriptor');
        let returns = 0;
        const result = new Proxy({done:true}, {
            getOwnPropertyDescriptor(target,key) {
                if (key === 'value') abort.abort(primary);
                return Reflect.getOwnPropertyDescriptor(target,key);
            }
        });
        const reader = renderSequence(() => ({
            next() { return result; }, return() { returns++; return {done:true}; }
        }),{signal:abort.signal}).getReader();
        await assert.rejects(reader.read(),error=>error===primary);
        await later(); assert.equal(returns,1);
    },
    async 'next-then'(renderSequence) {
        const primary = Error('next then getter');
        let returns = 0;
        const reader = renderSequence(() => ({
            next() { return { get then() { throw primary; }, value:Promise.reject(Error('discarded next value')) }; },
            return() { returns++; return {done:true}; }
        })).getReader();
        await assert.rejects(reader.read(),error=>error===primary);
        await later(); assert.equal(returns,1);
    },
    async 'return-then'(renderSequence) {
        const primary = Error('return then getter');
        let returns = 0;
        const reader = renderSequence(() => ({
            next() { return {done:false,value:'tea'}; },
            return() { returns++; return { get then() { throw primary; }, value:Promise.reject(Error('discarded return value')) }; }
        })).getReader();
        await reader.read();
        await assert.rejects(reader.cancel(),error=>error===primary);
        await later(); assert.equal(returns,1);
    },
    async 'return-proxy'(renderSequence) {
        let returns = 0;
        const reader = renderSequence(() => ({
            next() { return {done:false,value:'tea'}; },
            return() {
                returns++;
                return new Proxy({done:true},{getOwnPropertyDescriptor(){throw Error('descriptor trap');}});
            }
        })).getReader();
        await reader.read(); await reader.cancel(); assert.equal(returns,1);
    },
    async 'factory-next'(renderSequence) {
        const primary = Error('invalid factory next getter');
        const reader = renderSequence(() => {
            const invalid = Promise.reject(Error('invalid async factory'));
            Object.defineProperty(invalid,'next',{get(){throw primary;}});
            return invalid;
        }).getReader();
        await assert.rejects(reader.read(),error=>error===primary);
        await later();
    },
    async 'mapper-abort-input'(renderSequence) {
        const abort = new AbortController(), reason = Error('abort from mapper');
        let returns = 0, nexts = 0, reads = 0, work;
        const reader = renderSequence(() => ({
            next() {
                nexts++;
                const value = Promise.reject(Error('abandoned original'));
                Object.defineProperty(value, 'then', { get() { reads++; throw Error('do not inspect then'); } });
                return { done: false, value };
            },
            return() { returns++; return { done: true }; }
        }), {
            signal: abort.signal,
            render(input, signal) {
                assert(input instanceof Promise);
                work = signal;
                abort.abort(reason);
                return Promise.reject(Error('abandoned replacement'));
            }
        }).getReader();
        await assert.rejects(reader.read(), error => error === reason);
        await later();
        assert.equal(work.reason, reason);
        assert.equal(nexts, 1);
        assert.equal(returns, 1);
        assert.equal(reads, 0);
    },
    async 'mapper-cancel-input'(renderSequence) {
        const reason = Error('cancel from mapper');
        let returns = 0, reads = 0, cancelled, work, nexts = 0;
        const lazy = { get then() { reads++; throw Error('do not start lazy thenable'); } };
        const reader = renderSequence(() => ({
            next() {
                nexts++;
                const value = [Promise.reject(Error('abandoned nested input')), lazy];
                Object.defineProperty(value, '2', { get() { reads++; throw Error('do not read array accessor'); } });
                return { done: false, value };
            },
            return() { returns++; return { done: true }; }
        }), {
            render(input, signal) {
                assert(Array.isArray(input));
                work = signal;
                cancelled = reader.cancel(reason);
                return Promise.reject(Error('abandoned replacement'));
            }
        }).getReader();
        assert.equal((await reader.read()).done, true);
        await cancelled; await later();
        assert.equal(work.reason, reason);
        assert.equal(returns, 1);
        assert.equal(nexts, 1);
        assert.equal(reads, 0);
    },
    async 'mapper-abort-shared-promise'(renderSequence) {
        const abort = new AbortController(), reason = Error('abort from shared mapper');
        let species = 0;
        class Tracked extends Promise {
            static get [Symbol.species]() { species++; return Promise; }
        }
        const reader = renderSequence(() => ({
            next() { return { done: false, value: new Tracked((_, reject) => reject(Error('abandoned shared'))) }; }
        }), {
            signal: abort.signal,
            render(input) {
                abort.abort(reason);
                return [input, input];
            }
        }).getReader();
        await assert.rejects(reader.read(), error => error === reason);
        await later();
        assert.equal(species, 1);
    },
    async 'mapper-abort-throw'(renderSequence) {
        const abort = new AbortController(), reason = Error('abort before mapper throws');
        let returns = 0;
        const reader = renderSequence(() => ({
            next() { return { done: false, value: Promise.reject(Error('abandoned during throw')) }; },
            return() { returns++; return { done: true }; }
        }), {
            signal: abort.signal,
            render() { abort.abort(reason); throw Error('secondary mapper failure'); }
        }).getReader();
        await assert.rejects(reader.read(), error => error === reason);
        await later(); assert.equal(returns, 1);
    },
    async 'mapper-success-owns-input'(renderSequence) {
        let species = 0, reads = 0, nexts = 0;
        class Tracked extends Promise {
            static get [Symbol.species]() { species++; return Promise; }
        }
        const lazy = { get then() { reads++; throw Error('do not start lazy thenable'); } };
        const data = new Tracked((_, reject) => reject(Error('caller handles input')));
        // The caller observes its source when the mapper does not return it.
        let handled;
        data.catch(error => { handled = error.message; });
        const reader = renderSequence(() => ({
            next() { return ++nexts === 1 ? { done: false, value: data } : nexts === 2 ? { done: false, value: lazy } : { done: true }; }
        }), {
            render(input) { assert(input === data || input === lazy); return 'ok'; }
        });
        assert.equal(await new Response(reader).text(), 'okok');
        await later();
        assert.equal(handled, 'caller handles input');
        assert.equal(species, 1);
        assert.equal(reads, 0);
    },
    async 'discarded-accessor'(renderSequence) {
        let reads = 0, returns = 0;
        const result = {done:true,get value(){reads++;throw Error('do not access discarded value');}};
        const natural = renderSequence(()=>({next(){return result;}})).getReader();
        assert.equal((await natural.read()).done,true);
        const cancel = renderSequence(()=>({
            next(){return {done:false,value:'tea'};},return(){returns++;return result;}
        })).getReader();
        await cancel.read();await cancel.cancel();assert.equal(returns,1);assert.equal(reads,0);
    }
};

const entry = process.argv[2] ?? 'lume-ssr';
const name = process.argv[3];
if (name && name !== '--observe') {
    const { renderSequence } = await import(entry);
    await cases[name](renderSequence);
    await later();
    console.log('passed');
} else {
    const results = [];
    for (const key of Object.keys(cases)) {
        const run = spawnSync(process.execPath, ['--unhandled-rejections=strict',fileURLToPath(import.meta.url),entry,key],
            {encoding:'utf8',timeout:5000});
        const error = run.stderr.split('\n').find(line=>/^(Error|TypeError|AssertionError)/.test(line)) ?? '';
        results.push({case:key,status:run.status,passed:run.status===0,error});
    }
    console.log(JSON.stringify({node:process.version,results},null,2));
    if (name !== '--observe') assert(results.every(result=>result.passed),'An isolated sequence edge case failed');
}
