// Run with Node 22+ against a local Chromium DevTools endpoint.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const [endpoint, basePath, candidatePath] = process.argv.slice(2);
const before = JSON.parse(readFileSync(basePath, 'utf8'));
const after = JSON.parse(readFileSync(candidatePath, 'utf8'));
assert.deepEqual(before.rows.map(row => row.name), after.rows.map(row => row.name));
const targets = await (await fetch(new URL('/json/list', endpoint))).json();
const target = targets.find(tab => tab.type === 'page' && tab.url === 'about:blank');
assert.ok(target, 'Open an about:blank tab in the local test browser');
const socket = new WebSocket(target.webSocketDebuggerUrl);
const browserCheck = (rows) => rows.map(({ name, html }) => {
    const document = new DOMParser().parseFromString('<!doctype html>' + html, 'text/html');
    return {
        name,
        attribute: document.documentElement.getAttribute('lang'),
        reflected: document.documentElement.lang,
        bodyMatchesEn: document.body.matches(':lang(en)'),
        bodyMatchesFr: document.body.matches(':lang(fr)')
    };
});

const variants = [before, after];
const inputs = variants.flatMap(({ rows }) => rows.flatMap(row =>
    [row.on, row.off].map(({ html }) => ({ name: row.name, html }))));
let dom;
try {
    dom = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Chromium did not return parser results')), 8000);
        socket.addEventListener('error', () => {
            clearTimeout(timer);
            reject(new Error('Chromium WebSocket failed'));
        }, { once: true });
        socket.addEventListener('message', ({ data }) => {
            const reply = JSON.parse(data);
            if (reply.id !== 1) return;
            clearTimeout(timer);
            if (reply.error || reply.result.exceptionDetails) {
                reject(new Error(JSON.stringify(reply.error ?? reply.result.exceptionDetails)));
            } else {
                resolve(reply.result.result.value);
            }
        });
        socket.addEventListener('open', () => socket.send(JSON.stringify({
            id: 1,
            method: 'Runtime.evaluate',
            params: {
                expression: '(' + browserCheck + ')(' + JSON.stringify(inputs) + ')',
                returnByValue: true
            }
        })), { once: true });
    });
} finally {
    socket.close();
}

const browser = (await (await fetch(new URL('/json/version', endpoint))).json()).Browser;
const mismatches = { beforeWarnings: 0, afterWarnings: 0, beforeMarkup: 0, afterMarkup: 0 };
const warning = '<html> is missing a lang attribute (e.g. lang="en").';
const offset = before.rows.length * 2;
const rows = after.rows.map((row, index) => {
    const baseline = before.rows[index];
    const baseDOM = dom[index * 2];
    const baseOffDOM = dom[index * 2 + 1];
    const candidateDOM = dom[offset + index * 2];
    const candidateOffDOM = dom[offset + index * 2 + 1];
    const { name, expectedLang, expectedWarning } = row;
    const expected = {
        name,
        attribute: expectedLang,
        reflected: expectedLang ?? '',
        bodyMatchesEn: expectedLang === 'en',
        bodyMatchesFr: expectedLang === 'fr'
    };
    const expectedMessages = expectedWarning ? [warning] : [];
    assert.deepEqual(row.on.warnings, expectedMessages, name);
    assert.deepEqual(row.off, baseline.off, name);
    assert.deepEqual(row.off.warnings, [], name);
    assert.equal(row.on.reads, row.off.reads, name);
    assert.deepEqual(candidateDOM, expected);
    assert.deepEqual(candidateOffDOM, expected);
    assert.deepEqual(baseOffDOM, expected);
    mismatches.beforeWarnings += Number(JSON.stringify(baseline.on.warnings) !== JSON.stringify(expectedMessages));
    mismatches.afterWarnings += Number(JSON.stringify(row.on.warnings) !== JSON.stringify(expectedMessages));
    mismatches.beforeMarkup += Number(baseline.on.html !== baseline.off.html);
    mismatches.afterMarkup += Number(row.on.html !== row.off.html);
    return {
        name, expectedLang, expectedWarning,
        offHTML: row.off.html,
        before: { ...baseline.on, parsedLang: baseDOM.attribute },
        after: { warnings: row.on.warnings, reads: row.on.reads, parsedLang: candidateDOM.attribute },
        bodyLanguage: { en: candidateDOM.bodyMatchesEn, fr: candidateDOM.bodyMatchesFr }
    };
});
const getter = rows.find(row => row.name === 'stateful getter');
assert.equal(getter.before.reads, 2);
assert.equal(getter.before.parsedLang, null);
assert.equal(getter.after.reads, 1);
assert.equal(getter.after.parsedLang, 'en');
console.log(JSON.stringify({ node: after.node, browser, mismatches }));
for (const row of rows) console.log(JSON.stringify(row));
