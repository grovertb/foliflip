# Getting started

```sh
npm install foliflip
```

The container needs a height of its own. This is the most common mistake: without it, nothing shows.

```html
<div id="viewer" style="height: 80vh"></div>
```

```ts
import { createFlipBook } from 'foliflip';
import 'foliflip/style.css';

createFlipBook(document.querySelector<HTMLElement>('#viewer')!, {
  pageCount: 8,
  renderPage(pageIndex, element) {
    element.innerHTML = `<h2>Page ${pageIndex + 1}</h2><button>Buy</button>`;
  },
});
```

Drag a corner, or use the buttons or the arrow keys. From about 725 px wide it shows two pages when they fit.

## What do you want to show?

| You have | Use |
|---|---|
| Images | A [book](books.md) |
| Images with products to tap | A [book](books.md) with `foliflip/hotspots` |
| HTML | `pageCount` and `renderPage`, as above |
| React components | [`@foliflip/react`](../packages/react/README.md) |
| Vue, Svelte, Angular or WordPress | A [recipe](recipes.md) |
| A PDF, on the web | [`@foliflip/pdf`](../packages/pdf/README.md) |
| A phone app | [React Native](react-native.md) or [Flutter](flutter.md), also with PDF files |

Add [`zoom()`](../packages/web/README.md#zoom) to enlarge any of them.

## Without a bundler

Copy `foliflip.min.js` and `style.css` from `node_modules/foliflip/dist` to your site:

```html
<link rel="stylesheet" href="/foliflip/style.css">
<div id="viewer" style="height: 80vh"></div>
<script type="module">
  import { createFlipBook } from '/foliflip/foliflip.min.js';

  createFlipBook(document.querySelector('#viewer'), {
    pageCount: 8,
    renderPage(i, element) {
      element.textContent = `Page ${i + 1}`;
    },
  });
</script>
```

[A whole page](recipes.md#a-page-without-a-bundler), that also changes the book and closes it.

## Good to know

- Page numbers in the code start at 0; in the labels, at 1.
- Only the open pages and their neighbours exist: three in single page, six in pairs. What a page must remember goes outside it.
- Fonts in pages can use `cqw`, a hundredth of the width of the page, so they grow with it. They need Chrome 105 or Safari 16: for older ones, write a size in `px` before it.
- Call `destroy()` on what `createFlipBook` returns when you remove the container.
