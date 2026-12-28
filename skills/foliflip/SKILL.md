---
name: foliflip
description: Adds a page-flip viewer (flipbook, digital catalogue, magazine, PDF that turns pages) to a web, React, Vue, Svelte, Angular, WordPress, React Native or Flutter project with FoliFlip. Use it to create one, to move from page-flip or react-pageflip, or when a FoliFlip viewer does not show or does not turn.
---

# FoliFlip

Install `foliflip`. Add `@foliflip/react` for React, or `@foliflip/pdf` and `pdfjs-dist` for PDF files on the web. There, always import `foliflip/style.css` once.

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

## Vue, Svelte, Angular, WordPress or no bundler

There is no package: copy the component of the [recipes](../../docs/recipes.md), that removes what it creates. They also have a WebView for React Native apps that cannot use Reanimated 4.

## React Native

Install `@foliflip/react-native`, `react-native-reanimated`, `react-native-worklets` and `react-native-gesture-handler`. There is no CSS and there are no plugins: zoom and hotspots are included. For PDF files add `@foliflip/react-native-pdf`, that has native code: `openPdf(pathOrAddress)` gives the `source` for `<FlipBook {...pdf.source} />`, and `close()`. [Guide](../../docs/react-native.md).

```tsx
import { FlipBook } from '@foliflip/react-native';
import { Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

export const Pages = ({ pages }: { pages: string[] }) => (
  <GestureHandlerRootView style={{ flex: 1 }}>
    <FlipBook style={{ flex: 1 }} pageCount={pages.length} renderPage={(i) => <Text>{pages[i]}</Text>} />
  </GestureHandlerRootView>
);
```

## Flutter

Add `foliflip` to `pubspec.yaml`. Put `FlipBook` where it has a limit in both directions, such as an `Expanded`. For PDF files add `foliflip_pdf`: `openPdf(pathOrAddress)` gives `pageCount`, `pageAspectRatio`, `renderPage` and `renderZoom` for `FlipBook`, and `close()`. [Guide](../../docs/flutter.md).

```dart
import 'package:flutter/widgets.dart';
import 'package:foliflip/foliflip.dart';

Widget pages(List<String> pages) => FlipBook(
  pageCount: pages.length,
  renderPage: (context, i) => Center(child: Text(pages[i])),
);
```

The packages for React Native and Flutter are not published yet: the guides say how to use them from a copy of the repository. The ones for PDF files were tried on a phone with Android 13 and on emulators with Android 12 and 16. Tell the user that their iPhone part is written but has never been compiled or tried.

## Frequent mistakes

- **Nothing shows:** the container has no height. Give it one, such as `80vh`.
- **`BookError`:** its `path` says which field is wrong. Every page needs `alt`, or `"blank": true` when it is empty. Images are relative paths or `https://`.
- **A hotspot does nothing:** `hotspots()` is not in `plugins`. That list is only read when the viewer is created.
- **React starts the book again or loads its images twice:** `book` is a new object in each render. Create it outside, or with `useMemo`.
- **A form in a page is lost:** pages far from the open one are removed. Keep their data outside.
- **The links of a PDF:** they work on their own, without `hotspots()`. In `openPdf`, `onLinkTap` tells the app and `links: false` turns them off. On the web, `linkTarget: '_blank'` opens them in another tab. In a phone app the web ones only work with `onLinkTap`, that has to open them. They need Android 15, that also loses some of the ones to pages.
- **A PDF does not open:** `openPdf` throws a `PdfError`, and its `reason` says why: `password-needed`, `password-wrong`, `invalid-file`, `server`, `connection`, `old-browser` or `unknown`. In a phone app, `old-system` instead of `old-browser`: a file with a password before Android 15. In Flutter they are `PdfErrorReason.passwordNeeded` and so on.
- **A link to another page:** in `renderPage`, use the `goTo` of the context: `renderPage(i, element, { goTo })`, or `renderPage={(i, { goTo }) => …}` in React.
- **A page shows only its number and "Try again":** its image, its piece of the PDF or its `renderPage` failed. `onError` says why. Translate the button with `labels.retry`.
- **Colors:** set `--ff-paper`, `--ff-ink` and `--ff-focus`. Only the [classes of the documentation](../../docs/options.md#styles) are public.
- **Do not write plugins:** `PluginHost` and `PluginPage` are experimental.
- **A PDF shows blank photos:** the folder `wasm` of `pdfjs-dist` was not copied. See the README of `@foliflip/pdf`.
- Pages start at 0 in the code.
