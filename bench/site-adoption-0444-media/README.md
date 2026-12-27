# Narrow-screen table focus: recorded evidence

The same Lume SSR examples page, built with Lume Docs 0.44.0 (before) and 0.44.4 (after). Keyboard focus is clipped on the right before the update and fully visible after it wraps. The full adoption audit measured 12/23 versus 23/23 fully visible table links at 320px on both root and subpath mounts. This is a scoped layout check, not an accessibility certification.

- `Lume-SSR-mobile-before-after.png`: unaltered 320 × 850 browser panels, same light theme, scroll position (2472px) and Tab focus on “Public representation caching”; labels added outside the images. 664 × 938, 155,577 bytes.
- `Lume-SSR-mobile-keyboard.mp4`: real simultaneous keyboard traversal of the first eight table links in two local Chromium pages; normal speed with initial navigation trimmed and labels added. Silent H.264, 664 × 938, 9.96 seconds, 216,862 bytes.

Both were recorded on local loopback, JavaScript disabled, Chromium 156.0.8078.4 (Chrome for Testing headless shell) and Playwright Core 1.64.1. No deployed site or physical phone was used. The screen recording shows the actual focus movement, not an animation or a mockup.

## Provenance

| Input | Exact commit | SHA-256 of packed generator |
| --- | --- | --- |
| SSR site source | `5a29529e8c208b22aa130f884895b0d0d252fc44` | — |
| Docs 0.44.0 | `e8300f1dec69554245530dbe413a21082b2dc560` | `85c9d0ad3d7e3fdcc1bbc745c9a54591259025e33b23a088e2fc370946ac901f` |
| Docs 0.44.4 | `fa6f21fd145243938b00dc42a1e9a33649527500` | `e04cf8262dc33a93638888b0f2207cfd62c96190b541b01899c0d065cadeb352` |

The exact original media hashes:

```
d1d6753e7c523cf50fcfbcf6132b8a52d338da9bbd2a86694e46f50d02f973cb  Lume-SSR-mobile-before-after.png
60dfa062821b58374984a7d25e0646296ca83453fb3801a152ee2f62306e2db9  Lume-SSR-mobile-keyboard.mp4
```

## Reproduce the capture

Follow the packed-generator instructions in [the adoption proof](../../site/ADOPTION-0444.md) and build the exact same site source with both generators at base `/`. In an empty scratch directory outside the checkout, copy the old and new static build directories to `old-site/` and `new-site/` respectively. The original capture script is included here; copy it into that scratch directory. Install its pinned browser tooling with:

```sh
npm install --prefix tools --ignore-scripts --no-audit --no-fund playwright-core@1.64.1
./tools/node_modules/.bin/playwright-core install ffmpeg
curl -fLO https://storage.googleapis.com/chrome-for-testing-public/156.0.8078.4/linux64/chrome-headless-shell-linux64.zip
unzip chrome-headless-shell-linux64.zip
node capture.mjs
```

The Chrome zip SHA-256 was `c3e50596aef52c58f8fda3c6b3411c33d34c88b177b3ed1c2243359fd3b8ba20`. The script uses Chromium's sandbox, binds two temporary local static servers, and blocks outside requests. It records `old.webm`, `new.webm`, and PNG snapshots at matching Tab positions, including `old-4.png` and `new-4.png`. The proof image places those two original PNGs side by side without rescaling, and the clip combines the two webm recordings after trimming their startup (2.8s left, 2.4s right in this recording). Recording startup and compression can vary, so independently align new recordings if repeating the comparison.

This folder holds optional evidence only. It is not site content, is not distributed in the renderer's npm package, and can be removed without changing the library or documentation website.
