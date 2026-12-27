# Coming from page-flip

[page-flip](https://github.com/Nodlik/StPageFlip) (StPageFlip) showed how good this could feel. Its last version is from April 2021. This guide moves its basic example, and says what you lose.

## Before

```js
import { PageFlip } from 'page-flip';

const pageFlip = new PageFlip(document.getElementById('book'), { width: 400, height: 600 });
pageFlip.loadFromHTML(document.querySelectorAll('.my-page'));
pageFlip.on('flip', (e) => console.log(e.data));
```

## After

```ts
import { createFlipBook } from 'foliflip';
import 'foliflip/style.css';

const pages = [...document.querySelectorAll<HTMLElement>('.my-page')];
for (const page of pages) page.remove();

const viewer = createFlipBook(document.getElementById('book')!, {
  pageCount: pages.length,
  pageAspectRatio: 400 / 600,
  cover: false,
  tapToTurn: true,
  renderPage: (i, element) => element.append(pages[i]!),
  onPageChange: (e) => console.log(e.pageIndex),
});
```

Four things to check:

1. **Give `#book` a height**, such as `height: 80vh`. The book fits inside its container; it no longer sets its size.
2. `cover: false` and `tapToTurn: true` keep what page-flip does by default. Try without them: with `tapToTurn` off, the text and the buttons of a page are easier to use.
3. Pages far from the open one are out of the document, so `document.querySelector` does not find them. The `pages` array keeps them, with what was written in their fields.
4. page-flip showed each page and gave it the size of the sheet. Now your CSS does it: `.my-page { display: block; box-sizing: border-box; height: 100% }`.

For images, `loadFromImages([...])` becomes a [book](books.md), which also gives each phone the size it needs. The quickest way:

```ts
import { createFlipBook } from 'foliflip';
import 'foliflip/style.css';

const images = ['1.jpg', '2.jpg', '3.jpg'];

createFlipBook(document.getElementById('book')!, {
  book: {
    format: 1,
    title: 'Catalogue',
    pages: images.map((src, i) => ({ id: `p${i + 1}`, width: 400, height: 600, alt: `Page ${i + 1}`, images: [{ width: 400, src }] })),
  },
});
```

Each `src` is a relative path or an `https://` address, with `%20` for the spaces. For `data:`, `blob:` or `http:`, use `renderPage` with an `<img>`.

## Settings

| page-flip | FoliFlip | |
|---|---|---|
| `width`, `height` | `pageAspectRatio` | Width divided by height |
| `size`, `minWidth`, `maxWidth`, `minHeight`, `maxHeight`, `autoSize` | CSS of the container | |
| `startPage` | `initialPageIndex` | Both start at 0 |
| `showCover` | `cover` | Off by default there, on here. There are no hard covers |
| `usePortrait` | `spread` | `true` is `'auto'` and `false` is `'double'`. `'single'` is new |
| `useMouseEvents` | `drag` and `tapToTurn` | For `false`, turn both off |
| `showPageCorners` | `cornerHint` | |
| `disableFlipByClick` | `tapToTurn` | The opposite: here a tap does not turn unless you ask |
| `mobileScrollSupport`, `swipeDistance`, `clickEventForward` | Not needed | A vertical move scrolls, and buttons and links work |
| `drawShadow`, `maxShadowOpacity`, `flippingTime`, `startZIndex` | None | |
| `data-density="hard"` | None | |

## Methods

| page-flip | FoliFlip |
|---|---|
| `loadFromHTML()`, `updateFromHtml()` | `pageCount` and `renderPage`; later, `update({ pageCount, renderPage })` |
| `loadFromImages()`, `updateFromImages()` | `book`; later, `update({ book })` |
| `flipNext()`, `flipPrev()`, `flip(n)` | `next()`, `prev()`, `goTo(n)` |
| `turnToNextPage()`, `turnToPrevPage()`, `turnToPage(n)` | The same, with `{ animate: false }` |
| `getCurrentPageIndex()` | `pageIndex` |
| `getOrientation()` | `visiblePages.length`: 2 when a pair is open |
| A link in a page to another one | `goTo` of `renderPage(i, element, { goTo })` |
| `getPageCount()`, `getBoundsRect()` | None: you know the count, and `getBoundingClientRect()` gives the box |
| `destroy()` | `destroy()`. Your container stays in the page |

## Events

| page-flip | FoliFlip |
|---|---|
| `flip`, with `e.data` | `onPageChange`, with `e.pageIndex` |
| `changeState` | `onTurnStart` and `onTurnEnd` |
| `changeOrientation` | None. `onPageChange` has `visiblePages` |
| `init`, `update` | Not needed: the viewer is ready when `createFlipBook` returns |

Events are options, not `on()`.

## When to stay

- You need hard covers, or your own duration or shadow.
- You support browsers older than Chrome 102, Safari 15.5 or Firefox 112.
- It works and nobody complains.
