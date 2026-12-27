# Books

A book is a JSON file with the pages, their images and the places to tap. The [schema](../schema/book-1.schema.json) helps your editor to complete and check it. The same file works on the web, in [React Native](react-native.md) and in [Flutter](flutter.md).

```json
{
  "format": 1,
  "title": "Tools of the season",
  "lang": "en",
  "pages": [
    {
      "id": "cover", "width": 1600, "height": 2263, "alt": "A drill on a workbench",
      "images": [
        { "width": 320, "src": "cover-320.webp" },
        { "width": 1080, "src": "cover-1080.webp" },
        { "width": 1600, "src": "cover-1600.webp" },
        { "width": 2160, "src": "cover-2160.webp", "use": "zoom" }
      ]
    },
    {
      "id": "drills", "width": 1600, "height": 2263, "alt": "Two drills",
      "text": "Hammer drill 13 mm, $ 59. Cordless drill 12 V, $ 79.",
      "images": [{ "width": 320, "src": "drills-320.webp" }, { "width": 1080, "src": "drills-1080.webp" }],
      "hotspots": [
        { "id": "a", "x": 0.1, "y": 0.2, "w": 0.4, "h": 0.3, "label": "Add the hammer drill, $ 59", "data": { "sku": "T-13" } },
        { "id": "b", "x": 0.1, "y": 0.9, "w": 0.8, "h": 0.05, "label": "Back to the cover", "href": "#cover" }
      ]
    }
  ]
}
```

```ts
import { createFlipBook } from 'foliflip';
import { hotspots } from 'foliflip/hotspots';
import { zoom } from 'foliflip/zoom';
import 'foliflip/style.css';

const url = '/catalogue/book.json';

createFlipBook(document.querySelector<HTMLElement>('#viewer')!, {
  book: await (await fetch(url)).json(),
  baseUrl: url,
  plugins: [zoom(), hotspots()],
  onHotspotTap({ hotspot }) {
    if (hotspot.data) console.log('Add', hotspot.data.sku);
  },
});
```

## Images

Give each page several widths. The smallest shows at once, and then the browser picks the one that fits the screen.

| Width | For |
|---:|---|
| 320 | Shows while the others arrive |
| 1080 | Phones |
| 1600 | Computers |
| 2160, with `"use": "zoom"` | Only the enlarged page, with the zoom plugin |

Each `src` is a relative path or an `https://` address, with `%20` for the spaces.

WebP at a quality of 80 is a good start. `width` and `height` of the page only give its proportions. The sheet has those of the first page, and a page with others is centered in it.

Every page needs an `alt`. Only an empty sheet goes without it, with `"blank": true` and no images or hotspots.

The book can also say `"cover": false`, for a first page that is not alone, and `"direction": "rtl"`.

## Hotspots

`x`, `y`, `w` and `h` go from 0 to 1, from the top left corner of the page.

- With an `href`, it is a link. `#drills` goes to that page of the book. The others open in the same tab, or in a new one with `hotspots({ target: '_blank' })`.
- With only `data`, it is a button. What to do is up to `onHotspotTap`.
- With both, call `event.preventDefault()` to stop the link.

`label` is what a screen reader says. Write what happens and the price: "Add the hammer drill, $ 59".

## Mistakes in the file

`createFlipBook` throws a `BookError`, and its `path` says where:

```ts
import { BookError, parseBook, type Book } from 'foliflip';

export function read(json: unknown): Book | null {
  try {
    return parseBook(json);
  } catch (error) {
    if (error instanceof BookError) console.error(error.path, error.message); // pages[3].height …
    return null;
  }
}
```
