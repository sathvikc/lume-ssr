# Page transitions without browser JavaScript

A regular link can animate a product image between two server-rendered pages. The browser manages the transition; Lume SSR only renders ordinary HTML.

Use this CSS on both same-origin pages:

```css
@media (prefers-reduced-motion: no-preference) {
    @view-transition { navigation: auto; }
    :root { view-transition-name: none; }
    .art { view-transition-name: stock-card; }
    ::view-transition-group(stock-card) { animation-duration: 280ms; }
    ::view-transition-old(stock-card) { display: none; }
    ::view-transition-new(stock-card) { animation: none; mix-blend-mode: normal; }
}
```

Give exactly one matching element on each page the `stock-card` name. The root rule avoids a whole-page crossfade; the last two rules show just the incoming image as it moves, avoiding two overlapping images. The link is still an ordinary `<a href="/mug">View mug</a>`. Keep the new page's heading and content meaningful even without animation.

The media query leaves reduced-motion users with ordinary navigation. Browsers without cross-document view transition support also navigate normally. Both documents must opt in; cross-origin links, direct address bar navigation and reloads are not guaranteed to animate. Never rely on the animation to convey information.

## Try it

In a temporary ESM project, install Lume SSR 0.13.1 or later and copy [server.mjs](server.mjs) into that directory. To test a checkout instead, install the tarball that `npm pack` creates there.

```sh
npm init -y
npm pkg set type=module
npm install lume-ssr@next
node server.mjs
```

Open the printed loopback address, press Tab to reach View mug, then Enter. The image grows and moves to its new position. Back to inventory returns to the list. The second link loads the same content without opting in to transitions. Turn on your system's reduced-motion setting to try the animation-free version.

This was verified with Chrome 156 and JavaScript disabled, not Safari, Firefox or a physical phone. See the [actual browser proof and screenshots](../../evidence/releases/0.13.1/native-page-transitions/README.md), [CSSWG specification draft](https://drafts.csswg.org/css-view-transitions-2/#cross-document-view-transitions) and [Chrome's cross-document guide](https://developer.chrome.com/docs/web-platform/view-transitions/cross-document).
