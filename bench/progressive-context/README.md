# Progressive marker contexts

A registered Suspense marker needs a live HTML div target. On the installed 0.3.6 release, parse5 8.0.0 found no live target for all fourteen probes (select, option, optgroup, textarea, title, script, style, template, iframe, xmp, noembed, noframes, noscript and plaintext). Those responses still contained a generated swap. Text-only elements held the marker as text; template held it in inert content. The 0.3.7 guard rejects each probe before its shell instead. The option and optgroup cases were nested in a select. The obsolete raw-text elements are parser controls, not recommended markup.

From a fresh checkout of either exact revision:

```sh
consumer="$(mktemp -d)"
npm pack --pack-destination "$consumer"
cp bench/progressive-context/probe.mjs "$consumer/" # take the probe from 0.3.7
cd "$consumer"
npm install --ignore-scripts --no-audit --no-fund --save-exact ./lume-ssr-*.tgz parse5@8.0.0
node probe.mjs safe     # use baseline for 0.3.6
```

Both modes also verify resolved output, whole-select replacement and a valid region outside an editable form. No browser execution, arbitrary HTML validation or generalized performance claim. References: [HTML parsing](https://html.spec.whatwg.org/multipage/parsing.html), [native controls](https://html.spec.whatwg.org/multipage/form-elements.html), [Hono streaming](https://hono.dev/docs/guides/jsx), [React select](https://react.dev/reference/react-dom/components/select), [React textarea](https://react.dev/reference/react-dom/components/textarea). Lume uses native HTML initial values, not controlled form props.

For the paired 100-row progressive measurement, supply two installed package entries:

```sh
node bench/progressive-context/compare.mjs /path/to/baseline/node_modules/lume-ssr/src/index.js /path/to/candidate/node_modules/lume-ssr/src/index.js
```

It requires identical complete HTML before timing, alternates order, and measures full stream reading. Use the same baseline entry twice or an identical separate module copy as controls. Shared-host measurements vary.
