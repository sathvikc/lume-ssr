# HTML language warning comparison

The [receipt](result.jsonl) compares installed tarballs from baseline `9295f3119b2ac175c5dcf06c034f01d3ecb41629` and product `f6c4bc41b8f663ad4db98ca7fdbe8c4c1c1fa39a`. Each version renders 17 cases with warnings on and off. Chromium's HTML parser reads the emitted document element, and its CSS engine checks whether the body matches `:lang(en)` or `:lang(fr)`. The probe records the exact warnings, HTML and getter or coercion counts. The one case that uses an earlier transform runs it in both modes.

## Reproduce

Pack each revision with `npm pack`, install its tarball in a separate empty directory using `npm install --offline --ignore-scripts --no-audit --no-fund /absolute/path/to/package.tgz`, and copy [probe.mjs](probe.mjs) beside that installation's `node_modules`. Run `node probe.mjs > terminal-0.11.0.json` in the baseline consumer and use `terminal-0.11.1.json` in the candidate. Launch a dedicated local headless Chromium profile with `--remote-debugging-port=0` and an `about:blank` tab. Use the port from that profile's `DevToolsActivePort` file.

```sh
node bench/lang-diagnostics/compare.mjs http://127.0.0.1:PORT /path/to/terminal-0.11.0.json /path/to/terminal-0.11.1.json
```

The observed run used Node 24.22.3 and Debian Chromium 156.0.8078.79 in headless single-process mode. The restricted host required `--no-sandbox` for this dedicated local fixture. The comparison uses no external pages or browser test dependency.
