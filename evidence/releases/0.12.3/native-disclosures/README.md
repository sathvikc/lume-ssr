# Native disclosure proof (0.12.3 follow-up)

The existing package already renders standard independent and exclusive `details` elements. No library runtime, declaration, dependency, version or published package change is needed.

[Run the small example](../../../../examples/native-disclosures/README.md). The fixture uses exact installed 0.12.3, archive SHA-256 `524b62bdd6970a9297392ad172e3d3269c069e6eb223a1ef195d856e5781418b`. TypeScript 5.4.5 and 5.9.3 each accepted the same JSX with NodeNext and Bundler resolution, zero diagnostics.

## What was actually tested

Chrome 156.0.8078.4, JavaScript disabled, local HTTP with `script-src 'none'`:

- Tab reaches the summary; Space opens Basic, Tab reaches its visible link, Tab reaches Team, Enter opens Team. Both remain open.
- Delivery Pickup is initially open, and Account Contact uses a distinct name. Space closes Pickup, Tab skips its hidden link, Enter opens Shipping. The Account group stays open.
- Chromium's actual accessibility tree exposes the summary names, disclosure roles and expanded states. This does not assert a full screen reader or WCAG audit.
- Negative control: reusing the same name across separate sections makes them a single group. The parser suppresses the second initial open; opening Account Privacy closes Delivery Pickup. Keep group names unique per instance and emit no more than one initial open per group.
- In the ordered HTTP response, the controls appeared before a held status. After the user opened Shipping and focused its summary, the status arrived; every open flag and the focused summary were unchanged. No generated scripts.
- Nineteen IDs were unique; all four real navigation routes returned 200 with their expected headings, and an unknown route returned 404.

| Actual response | HTML | gzip | Brotli |
| --- | ---: | ---: | ---: |
| Buffered | 2,302 B | 927 B | 655 B |
| Ordered stream | 2,312 B | 939 B | 666 B |

The first streamed read contained 2,249 bytes without the delayed status. Both outputs contain zero scripts. Compressed sizes use Node 24.24.0 defaults, not measured network transfer.

- [Browser accessibility and interaction receipt](browser-receipt.json)
- [HTTP receipt](http-receipt.json)
- [Exact package, core test, screenshot and site validation](validation.txt)
- [Desktop initial](desktop-initial.png), [mobile initial](mobile-initial.png), [mobile after keyboard interaction](mobile-interaction.png), [mobile after streamed status](mobile-stream.png)

These are actual Chromium screenshots, not mockups. Other browsers, physical devices and assistive technologies were not independently tested. The [HTML specification](https://html.spec.whatwg.org/multipage/interactive-elements.html#the-details-element) defines same-tree, same-name grouping and recommends avoiding exclusivity when it impedes comparison. The [W3C disclosure pattern](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/) and [Chrome guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-components/accordion) describe keyboard interaction and native controls.

## Reproduce

Follow the example instructions to compile `view.tsx` into `view.js` in an installed consumer. Copy [browser.py](browser.py) and [http.mjs](http.mjs) into that same temporary directory. Do not commit compiled or generated output.

```sh
node http.mjs
# Python Playwright installed, using a real local Chrome headless executable:
python browser.py /path/to/chrome-headless-shell > browser-receipt.json
```

Both scripts start and stop the loopback server; the browser script saves the four screenshots locally. The browser runs with JavaScript disabled. The release gate is local test machinery, not a production endpoint.
