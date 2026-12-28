# foliflip

Flipbook viewer with a realistic page fold and live HTML pages. No framework.

```sh
npm install foliflip
```

```html
<div id="viewer" style="height: 80vh"></div>
```

```ts
import { createFlipBook } from 'foliflip';
import 'foliflip/style.css';

const viewer = createFlipBook(document.querySelector<HTMLElement>('#viewer')!, {
  pageCount: 12,
  pageAspectRatio: 0.7071,
  renderPage(pageIndex, element) {
    element.innerHTML = `<h2>Page ${pageIndex + 1}</h2>`;
  },
  onPageChange: ({ pageIndex }) => console.log(pageIndex),
});

viewer.next();
viewer.goTo(5, { animate: false });
```

Call `viewer.destroy()` when you remove the container.

The container needs a height of its own. Only the current pages and their neighbours stay mounted: three in single page, six in pairs. `signal` is aborted when a page is unmounted.

Add `data-no-turn` to an element that needs the drag for itself, such as a slider or a map.

Colours: `--ff-paper` for the sheet, `--ff-ink` for its text and `--ff-focus` for the focus ring. The [public classes](https://github.com/grovertb/foliflip/blob/main/docs/options.md#styles) are in the documentation; the others can change.

Every option is documented in the types. Browsers: Chrome 102, Safari 15.5, Firefox 112 or later.

**[Documentation](https://github.com/grovertb/foliflip/blob/main/docs/README.md)** · Coming from [page-flip](https://github.com/grovertb/foliflip/blob/main/docs/migrate-from-page-flip.md) or [react-pageflip](https://github.com/grovertb/foliflip/blob/main/docs/migrate-from-react-pageflip.md)?

## A book from a JSON file

```ts
import { createFlipBook } from 'foliflip';
import { hotspots } from 'foliflip/hotspots';
import 'foliflip/style.css';

const url = '/catalogue/book.json';
const book = await (await fetch(url)).json();

createFlipBook(document.querySelector<HTMLElement>('#viewer')!, {
  book,
  baseUrl: url, // images and links are relative to it
  plugins: [hotspots()],
  onHotspotTap({ hotspot }) {
    if (hotspot.data) console.log('Add', hotspot.data.sku);
  },
});
```

```json
{
  "format": 1,
  "title": "Catalogue",
  "pages": [
    {
      "id": "p1", "width": 1600, "height": 2263, "alt": "Two drills",
      "images": [{ "width": 320, "src": "p1-320.webp" }, { "width": 1080, "src": "p1-1080.webp" }],
      "hotspots": [{ "id": "drill", "x": 0.1, "y": 0.2, "w": 0.4, "h": 0.3, "label": "Add the drill", "data": { "sku": "T-13" } }]
    }
  ]
}
```

The smallest image shows while the right one arrives, and before it, the number of the page. If the right one fails, there is a button to [try again](https://github.com/grovertb/foliflip/blob/main/docs/options.md#pages-that-fail). A hotspot with `href` is a link and one with only `data` is a button; `"href": "#p5"` goes to that page. A book with a mistake throws a `BookError` whose `path` says where, such as `pages[3].height`.

## Zoom

```ts
import { createFlipBook, type Book } from 'foliflip';
import { hotspots } from 'foliflip/hotspots';
import { zoom } from 'foliflip/zoom';
import 'foliflip/style.css';

export const open = (element: HTMLElement, book: Book) =>
  createFlipBook(element, { book, plugins: [zoom(), hotspots()] });
```

Pinch, double tap, two buttons, the `+`, `-` and `Escape` keys, and Ctrl with the wheel, up to 4 times. Change the limit with `zoom({ max: 3 })`. While enlarged, one finger or the arrows move the page and never turn it.

Above 1.5 times it asks for the largest image of the page, only for that page. Give it one of 2160 pixels with `"use": "zoom"`, so that it is not used before. Live pages are sharp as they are; if yours are images, draw a larger one in `renderZoom`.

With `tapToTurn`, a double tap does not zoom. The names of the buttons are `labels.zoomIn` and `labels.zoomOut`.

PDF files open with [`@foliflip/pdf`](https://github.com/grovertb/foliflip/blob/main/packages/pdf/README.md).
