# Accessibility

This page is about the web. See also the ones of [React Native](react-native.md#accessibility) and [Flutter](flutter.md#accessibility).

## What the viewer does

| For | |
|---|---|
| Screen readers | The viewer is a region with the title of the book. Each page is a group, "Page 3 of 40". Only the open pages can be read, and a turn announces the new number |
| Keyboard | Arrows, Page Up, Page Down, Home and End turn the pages. With zoom, `+`, `-` and `Escape`, and the arrows move the enlarged page. If the focused element goes away with its page, the focus goes to the viewer |
| Hands that cannot drag | The buttons do all that dragging does, and are 44 px |
| Reduced motion | Pages fade in 0.16 s instead of folding. The sheet still follows the finger |
| Pages that fail | A page that cannot be shown has a button to try again, 44 px high, that the keyboard and screen readers find after its links. When it is pressed, the focus goes to the viewer |
| PDF files | The words of each page are read, in the order they have in the file. A scanned page has no words. Its links can be reached with the keyboard, with their description or the words under them |

The tests run [axe](https://github.com/dequelabs/axe-core) on images, HTML, PDF, two pages, right to left, zoom and a sheet in the air. A tool finds only some of the problems: try your catalogue with a screen reader too.

## What is up to you

- A useful `alt` for every page, that a book requires, and `text` with its prices and names. A picture of a price list says nothing by itself.
- A clear `label` in each hotspot.
- `labels` in the language of the page. With HTML or a PDF, add also `book`, the name of the whole: a JSON book already has its title.

```ts
import { createFlipBook, type Book } from 'foliflip';

export const open = (element: HTMLElement, book: Book) =>
  createFlipBook(element, {
    book,
    labels: {
      previous: 'Página anterior',
      next: 'Página siguiente',
      zoomIn: 'Acercar',
      zoomOut: 'Alejar',
      retry: 'Reintentar',
      pages: (n, total) => (n.length > 1 ? `Páginas ${n[0]} y ${n[1]} de ${total}` : `Página ${n[0]} de ${total}`),
    },
  });
```

- If you hide the buttons with `controls: false`, give others that call `next()` and `prev()`. Without them, some people cannot turn the page.
- Enough contrast between `--ff-focus`, the ring of the focused element, and your background.
