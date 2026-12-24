---
name: foliflip
description: Adds a page-flip viewer (flipbook, digital catalogue, magazine, PDF that turns pages) to a web or React app with FoliFlip. Use it to create one, to move from page-flip or react-pageflip, or when a FoliFlip viewer does not show or does not turn.
---

# FoliFlip

Install `foliflip`. Add `@foliflip/react` for React, or `@foliflip/pdf` and `pdfjs-dist` for PDF files. Always import `foliflip/style.css` once.

## Images with products to tap

```ts
import { createFlipBook, type Book } from 'foliflip';
import { hotspots } from 'foliflip/hotspots';
import { zoom } from 'foliflip/zoom';
import 'foliflip/style.css';

const book: Book = {
  format: 1,
  title: 'Catalogue',
  pages: [
    {
      id: 'p1', width: 1600, height: 2263, alt: 'Two drills', text: 'Hammer drill, $ 59',
      images: [{ width: 320, src: 'p1-320.webp' }, { width: 1080, src: 'p1-1080.webp' }],
      hotspots: [{ id: 'a', x: 0.1, y: 0.2, w: 0.4, h: 0.3, label: 'Add the hammer drill, $ 59', data: { sku: 'T-13' } }],
    },
  ],
};

createFlipBook(document.querySelector<HTMLElement>('#viewer')!, {
  book,
  baseUrl: '/catalogue/',
  plugins: [zoom(), hotspots()],
  onHotspotTap: ({ hotspot }) => console.log(hotspot.data),
});
```

## Live pages

```ts
import { createFlipBook } from 'foliflip';
import 'foliflip/style.css';

const viewer = createFlipBook(document.querySelector<HTMLElement>('#viewer')!, {
  pageCount: 8,
  renderPage: (i, element) => {
    element.innerHTML = `<h2>Page ${i + 1}</h2>`;
  },
});
viewer.next();
```

## React

```tsx
'use client';

import { FlipBook } from '@foliflip/react';
import 'foliflip/style.css';

export const Pages = ({ pages }: { pages: string[] }) => (
  <FlipBook style={{ height: '80vh' }} pageCount={pages.length} renderPage={(i) => <p>{pages[i]}</p>} />
);
```

## Frequent mistakes

- **Nothing shows:** the container has no height. Give it one, such as `80vh`.
- **`BookError`:** its `path` says which field is wrong. Every page needs `alt`, or `"blank": true` when it is empty. Images are relative paths or `https://`.
- **A hotspot does nothing:** `hotspots()` is not in `plugins`. That list is only read when the viewer is created.
- **React starts the book again or loads its images twice:** `book` is a new object in each render. Create it outside, or with `useMemo`.
- **A form in a page is lost:** pages far from the open one are removed. Keep their data outside.
- **A PDF shows blank photos:** the folder `wasm` of `pdfjs-dist` was not copied. See the README of `@foliflip/pdf`.
- Pages start at 0 in the code.
