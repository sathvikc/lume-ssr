# Documentation maintenance: examples gallery

These are actual screenshots of the revised examples page in the 0.11.3 maintenance checkpoint. They are repository-only review material, not part of the package or generated documentation site.

| Local preview route | Desktop | Narrow viewport |
| --- | --- | --- |
| Root | [1280 × 720](gallery-root-1280.png) | [390 × 844](gallery-root-390.png) |
| GitHub Pages subpath | [1280 × 720](gallery-subpath-1280.png) | [390 × 844](gallery-subpath-390.png) |

Built with the same pinned Lume Docs CLI as the existing site: commit `fa6f21fd145243938b00dc42a1e9a33649527500`. The renderer example links point at the verified SSR base `02c0cdad13310d28bd1839f35b629c7554a4e038`.

Chromium 143.0.7499.4 checked both viewports at both bases with page JavaScript disabled. All four contexts fit the viewport, requested only the first screenshot initially, and displayed the native dialog screenshot with its correct alt text and dimensions. Keyboard activation opened the receipt and sandboxed report screenshots at their expected sizes. No scripts were present on the example page.

The CLI link diagnostic and HTTP audit also passed at both bases: 15 source pages, 12 assets, 17 HTML files including search pages, 793 local links/assets, 375 fragments, 34 GET and HEAD byte checks and a missing-route 404.

Reproduce with the commands in [site/README.md](../../site/README.md), passing a capture directory under evidence to `site/verify-gallery.mjs`. No hosted site or real mobile Safari session was tested.
