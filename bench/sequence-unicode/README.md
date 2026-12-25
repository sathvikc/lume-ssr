# Preserve Unicode across ordered fragments

The 0.5.1 ordered stream encoded each serialized fragment independently. A JavaScript text source that split an emoji between fragments could render two replacement characters instead of the emoji:

```js
import { renderSequence } from 'lume-ssr';

const tea = '🍵';
const body = renderSequence(async function* () {
    yield tea.slice(0, 1);
    yield tea.slice(1);
});
console.log(await new Response(body).text()); // 🍵 in 0.5.2; �� in 0.5.1
```

This also occurs with ordinary escaped or promised child text. It is not a browser HTML normalization issue. The Encoding Standard's TextEncoderStream keeps a possible leading surrogate between chunks, so its bytes match the concatenated string.

## Correction

Keep at most one trailing UTF-16 leading surrogate between serialized fragments. Encode the rest as before, and combine the held code unit with the next fragment, including across empty fragments. Encode a still-unpaired surrogate as U+FFFD at successful exhaustion; discard it on error, abort or cancellation. No prefetch or extra rendering, no transform-stream dependency, and no changes to escaping, buffered renderers, progressive swaps, APIs or types.

Ordinary well-formed fragment chunk boundaries remain unchanged. A fragment containing only the first half of a pair can emit an empty chunk, and an unmatched leading surrogate at EOF can require a final three-byte replacement chunk. Do not rely on transport chunks being complete graphemes or HTML elements. Prefer complete logical fragments or iterate text by code point when choosing your own text boundaries. This patch protects byte encoding, not arbitrary HTML parser validity.

## Evidence

The [frozen protocol](PROTOCOL.md) enumerates 2,196 cases, including all nonempty partitions of one-to-three-code-unit strings from eight values, empty/nested/async/raw cases and ordinary multilingual controls. Against independently escaped concatenated UTF-8 bytes:

| Actual installed package | Mismatches | Ordinary well-formed controls |
| --- | ---: | ---: |
| 0.5.1 (Node18.20.8 and24.24.0) | 136 / 2,196 each | 363 / 363, exact chunk boundaries |
| 0.5.2 (both runtimes) | 0 / 2,196 each | 363 / 363, exact chunk boundaries |

All twelve representative native TextEncoderStream checks matched the independent oracle. Same-yield nested text and buffered/resolved streams were already correct. In actual local HTTP, parse5 8.0.0 and sandboxed Chrome156.0.8078.4/Playwright1.64.1 (JS disabled), the old output showed �� in ordinary HTML, textarea, SVG and MathML text; the new output showed 🍵 in every native context. Actual 527-byte output exactly matches the buffered page (old 535 bytes). Escaped tag-like text remains literal, with no script/image nodes. [Browser receipt](evidence/browser.json) includes namespaces and actual DOM text, not visual or cross-browser claims.

192 strict core tests passed on Node18 and24. New tests cover the one-result-per-pull contract and exact cancellation/abort/error lifecycle with a held code unit. The original sequence report HTTP/browser receipt and the native HTTP/2 example receipt repeated byte for byte on the final installed 0.5.2. Six typed subpath exports and classic/automatic/development TSX pass unchanged.

## Performance

Reuse the unchanged 50,000-row patch-worker, sequence→sequence, two alternating seven-pair confirmations per sink and independent duplicate 0.5.1 A/A. All 84 fresh workers retained the historic 5,037,842 bytes, 50,002 chunks, hash and cursor lifetime. Actual Node24.24.0, shared Linux x64 host:

| Sink | Round | Old median ms | Candidate median ms | Paired median change |
| --- | --- | ---: | ---: | ---: |
| Immediate | 1 | 174.56 | 173.91 | −1.05% |
| Immediate | 2 | 173.42 | 172.79 | +3.57% |
| Paused | 1 | 229.71 | 237.30 | +1.73% |
| Paused | 2 | 229.79 | 229.84 | +2.08% |
| Immediate | Duplicate A/A | 169.99 | 179.36 | +3.04% |
| Paused | Duplicate A/A | 219.27 | 221.88 | +2.03% |

No consistent >15% slowdown met the predeclared gate. The experiment does not establish a speedup or production latency. [Every raw pair](evidence/benchmark.json.gz) and [summary](evidence/summary.json) retain the original measurements. The measured candidate runtime is byte-identical to the final package runtime; only sequence.js, two packaged Markdown files and package version metadata differ from 0.5.1. All 54 package paths and dependencies are unchanged.

## Reproduce

Pack the old revision `f028b0e91c8ae4938c8043ec3ec13dbf6383d7eb` and final 0.5.2 in separate installed consumers with npm; make another independent installed copy of 0.5.1 for A/A. Then:

```sh
node bench/sequence-unicode/corpus.mjs /absolute/old
node bench/sequence-unicode/corpus.mjs /absolute/final strict
node bench/sequence/patch-compare.mjs /absolute/old /absolute/final /absolute/duplicate-old
```

For the browser check, copy browser.mjs and corpus.mjs into an empty ESM tools directory with `npm install --ignore-scripts parse5@8.0.0 playwright@1.64.1`, then run:

```sh
node --unhandled-rejections=strict browser.mjs /absolute/old /absolute/final /absolute/chrome-headless-shell
```

[Corpus](evidence/corpus.json) · [Verified official Chrome setup](https://github.com/sathvikc/lume-docs/tree/4f3298e9fe507486d8da382b5fa39c81ab1e68fb/examples/external-docs/rtl-versions) · [WHATWG Encoding: TextEncoderStream](https://encoding.spec.whatwg.org/#interface-textencoderstream).
