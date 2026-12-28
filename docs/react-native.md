# React Native

[En español](es/react-native.md)

A native component, not a web view. The turn runs on the UI thread with Reanimated 4. If your app cannot use it, there is [a recipe with a WebView](recipes.md#a-webview-in-react-native).

> Early version, not on npm yet. Tried on two Android phones, at 60 and 120 Hz, one of them also with TalkBack. Not yet on an iPhone.

## Install

You need React Native 0.80 or later, with the new architecture and React 19.

```sh
npm install @foliflip/react-native react-native-reanimated react-native-worklets react-native-gesture-handler
```

Choose the versions of Reanimated and Worklets that [go with your React Native](https://docs.swmansion.com/react-native-reanimated/docs/guides/compatibility/). Without Expo, put `react-native-worklets/plugin` last in the plugins of `babel.config.js`.

Until the first release, pack it from a copy of the repository:

```sh
pnpm install
pnpm build
pnpm --filter @foliflip/react-native pack --pack-destination "$PWD/packed"
```

In your app, install that file, and the other three packages as above:

```sh
npm install ../foliflip/packed/foliflip-react-native-0.1.0.tgz
```

## First example

This is a whole `App.tsx`:

```tsx
import { FlipBook, type FlipBookController } from '@foliflip/react-native';
import { useRef } from 'react';
import { Button, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

export default function App() {
  const viewer = useRef<FlipBookController>(null);
  return (
    <GestureHandlerRootView style={styles.screen}>
      <FlipBook
        ref={viewer}
        style={styles.book}
        pageCount={8}
        renderPage={(pageIndex) => (
          <View style={styles.page}>
            <Text style={styles.title}>Page {pageIndex + 1}</Text>
            <Button title="Buy" onPress={() => console.log('Buy', pageIndex)} />
          </View>
        )}
      />
      <Button title="Cover" onPress={() => viewer.current?.goTo(0)} />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingVertical: 48, backgroundColor: '#e9e4da' },
  book: { flex: 1 },
  page: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 28 },
});
```

If nothing shows, `FlipBook` has no height: give it one, or `flex: 1` inside something that has it. If it fails with "GestureDetector must be used as a descendant of GestureHandlerRootView", put one above it. In a release build there is no error: the pages just do not follow the finger.

## A book from a JSON file

It is [the same file](books.md) as on the web, with its images and its places to tap.

```tsx
import { FlipBook, parseBook, type Book } from '@foliflip/react-native';
import { useEffect, useState } from 'react';
import { Linking } from 'react-native';

const url = 'https://example.com/catalogue/book.json';

export function Catalogue() {
  const [book, setBook] = useState<Book>();

  useEffect(() => {
    fetch(url)
      .then((response) => response.json())
      .then((json) => setBook(parseBook(json)))
      .catch((error) => console.error(error));
  }, []);

  return (
    <FlipBook
      style={{ flex: 1 }}
      book={book}
      baseUrl={url}
      onHotspotTap={({ hotspot, href }) => {
        if (href) Linking.openURL(href);
        else if (hotspot.data) console.log('Add', hotspot.data.sku);
      }}
    />
  );
}
```

- `book` can be `undefined` while it loads. Then keep the same object between renders: a new one is read again.
- `baseUrl` has to be a complete address if the images of the book are relative.
- `parseBook` throws a `BookError` if the file has a mistake, and its `path` says where. `FlipBook` also checks the book, and throws while it renders.
- `onError` tells which image failed. Without it, errors go to the console.
- Until an image arrives, the page shows its number. If the good one fails, the page has a button to try again, and it also tries when the reader gets to it.

### Images inside the app

`renderImage` draws the images with another component. Without a `baseUrl`, `source.uri` is the `src` of the JSON, without a leading `./`, so it can look for a file of the app:

```tsx
import { FlipBook, type Book } from '@foliflip/react-native';
import { Image } from 'react-native';

export const Offline = ({ book, files }: { book: Book; files: Record<string, number> }) => (
  // files is { 'cover-1080.webp': require('./cover-1080.webp'), … }
  <FlipBook style={{ flex: 1 }} book={book} renderImage={(image) => <Image {...image} source={files[image.source.uri]} />} />
);
```

For the component of `expo-image`: `renderImage={(image) => <ExpoImage {...image} />}`.

## Live pages

`renderPage` returns what a page shows, as in the first example. Its buttons work, and a drag that starts on a `Pressable` turns the page and does not press it.

Only the open pages and their neighbours stay mounted, 6 at most. The others lose their state, so keep an order or a form above `FlipBook`:

```tsx
import { FlipBook } from '@foliflip/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';

const products = ['Hammer drill', 'Cordless drill', 'Sander'];

export function Shop() {
  const [order, setOrder] = useState<string[]>([]);
  return (
    <>
      <Text>{order.length} in your order</Text>
      <FlipBook
        style={{ flex: 1 }}
        pageCount={products.length}
        renderPage={(i) => <Button title={`Add ${products[i]}`} onPress={() => setOrder([...order, products[i]!])} />}
      />
    </>
  );
}
```

## A PDF

It is a package apart, with native code: build the app again after installing it. The phone reads the file, so there is nothing else to download.

```sh
npm install @foliflip/react-native-pdf
```

Until the first release, add `--filter @foliflip/react-native-pdf` when you pack, and install its file too.

> Tried on a phone with Android 13 and on emulators with Android 12 and 16. **On iPhone it is written, but it has never been compiled or tried.**

```tsx
import { FlipBook } from '@foliflip/react-native';
import { openPdf, type PdfFile } from '@foliflip/react-native-pdf';
import { useEffect, useState } from 'react';
import { Linking } from 'react-native';

export function Catalogue({ address }: { address: string }) {
  const [pdf, setPdf] = useState<PdfFile>();

  useEffect(() => {
    const control = new AbortController();
    let file: PdfFile | undefined;
    openPdf(address, { signal: control.signal, onLinkTap: ({ href }) => void Linking.openURL(href) })
      .then((it) => setPdf((file = it)))
      .catch((error) => control.signal.aborted || console.error(error));
    return () => {
      control.abort();
      void file?.close();
      setPdf(undefined);
    };
  }, [address]);

  return pdf && <FlipBook style={{ flex: 1 }} {...pdf.source} />;
}
```

- The file is a path, a `file://` or `content://` address, or an `http(s)` one, that is downloaded whole first.
- Call `close()` when the viewer goes away or another file takes its place.
- The links and the words for screen readers need Android 15. Older versions show the pages without them, and do not open a file with a password.
- A link to a page turns to it. Any other is for your app, with `onLinkTap`. Android leaves out [some of the ones to pages](../packages/react-native-pdf/README.md#links-and-words): try the index of your files.
- Android does not draw [what was added over a page](../packages/react-native-pdf/README.md#pages), such as a stamp or a highlight.
- With zoom, the enlarged page is drawn again, sharper.

Passwords, progress and what each error means are [in its page](../packages/react-native-pdf/README.md).

## Hotspots

They are included: there is no plugin to add. `onHotspotTap` gets every tap.

| The hotspot has | `href` in the event | What happens |
|---|---|---|
| `"href": "#drills"` | `null` | The viewer goes to that page |
| Any other `href` | The complete address | Your app opens it |
| Only `data` | `null` | Your app reads `hotspot.data` |

## Two pages and right to left

With `spread="auto"` it shows two pages from about 725 points wide, when they fit: a tablet, or some phones on their side. `"single"` and `"double"` fix it. The first page stands alone, as a cover; `cover={false}` pairs it with the second.

```tsx
import { FlipBook } from '@foliflip/react-native';
import { Text } from 'react-native';

export const Manga = () => (
  <FlipBook style={{ flex: 1 }} pageCount={20} spread="double" direction="rtl" renderPage={(i) => <Text>{i + 1}</Text>} />
);
```

A JSON book can say its `direction` and its `cover`, and the props win. The direction does not follow the language of the phone.

## Zoom

Pinch, double tap and two buttons, up to 4 times. While enlarged, one finger moves the book and never turns a page. Asking for another page goes back to the normal size. Turn it off with `zoom={false}`.

- Above 1.5 times, the page in the middle gets its largest image. Give it one of 2160 pixels [with `"use": "zoom"`](books.md#images), so that it is not used before.
- What `renderPage` returns is only scaled. `renderZoom` can give a sharper version, that goes over the page above 1.5 times and does not take touches.
- A double tap on a hotspot or a button does not zoom, so they answer at once. With `tapToTurn`, no double tap does.

## Accessibility

- A screen reader finds the open pages, each with its name, "Page 3 of 40", its `alt`, its `text` and its hotspots. The others are hidden.
- With `spread="auto"`, it shows one page while VoiceOver or TalkBack is on: two side by side are too small for some. If you fix `"double"`, Android reads them in order; on an iPhone it is not tried.
- A link to another page, and the button to try again, take the screen reader to the name of the page.
- The page number is adjustable: swipe up or down on it to turn. The new number is announced.
- With reduced motion, a turn is a short fade and the zoom does not glide. The sheet still follows the finger.
- What is in `renderPage` is yours: give its buttons a name.
- With `controls={false}`, add your own buttons that call `next()` and `prev()`. Dragging cannot be the only way to turn.

The texts are in English. Translate them with `labels`:

```tsx
import { FlipBook, type Book, type Labels } from '@foliflip/react-native';

const labels: Partial<Labels> = {
  previous: 'Página anterior',
  next: 'Página siguiente',
  zoomIn: 'Acercar',
  zoomOut: 'Alejar',
  retry: 'Reintentar',
  pages: (n, total) => (n.length > 1 ? `Páginas ${n[0]} y ${n[1]} de ${total}` : `Página ${n[0]} de ${total}`),
};

export const Catalogo = ({ book }: { book: Book }) => <FlipBook style={{ flex: 1 }} book={book} labels={labels} />;
```

Without a JSON book, add `book` to them, the name of the whole.

## The gesture to go back

It competes with the one that turns the page. The viewer leaves a margin on each side for the one of Android. On iOS, turn it off in the screen of the book, with `gestureEnabled: false` in React Navigation, and add a button to close it.

## Props

Give a `book`, or `pageCount` with `renderPage`.

| Prop | Default | |
|---|---|---|
| `book` | | The parsed JSON of a [book](books.md) |
| `baseUrl` | | Address of that JSON. Its images and links are relative to it |
| `renderImage(image)` | `Image` | Gets `source`, `style`, `onLoad` and `onError`. Pass the four |
| `pageCount` | | |
| `renderPage(pageIndex, context)` | | What a page shows. See [what it gets](#what-renderpage-gets) |
| `renderZoom(pageIndex, context)` | | A sharper version of a page, shown over it while it is enlarged above 1.5 times |
| `pageAspectRatio` | `0.7071` | Width divided by height. A book uses the one of its first page |
| `initialPageIndex` | `0` | Only read at the start |
| `spread` | `'auto'` | `'auto'`, `'single'` or `'double'` |
| `direction` | What the book says, or `'ltr'` | `'rtl'` for Arabic, Hebrew or manga |
| `cover` | What the book says, or `true` | The first page stands alone |
| `drag` | `true` | |
| `zoom` | `true` | |
| `tapToTurn` | `false` | A tap turns the page |
| `motion` | `'auto'` | `'auto'` follows the phone; `'full'` or `'reduced'` |
| `controls` | `true` | Buttons and page number |
| `labels` | English | `book`, `previous`, `next`, `zoomIn`, `zoomOut`, `retry` and `pages` |
| `style` | | It needs a height |

| Event | Gets |
|---|---|
| `onPageChange` | `pageIndex`, `visiblePages` |
| `onTurnStart` | `from`, `to` |
| `onTurnEnd` | `pageIndex`, and `completed`, false when the sheet went back |
| `onHotspotTap` | `hotspot`, `pageIndex`, `href` |
| `onError` | `error`, `pageIndex` |

A `ref` gives a `FlipBookController`: `pageIndex`, `visiblePages`, `next()`, `prev()` and `goTo(pageIndex)`. The three methods accept `{ animate: false }`. Page numbers start at 0 in the code, and at 1 in the labels.

### What `renderPage` gets

For pages that load something, `renderPage` and `renderZoom` get what the images of a book use:

| | |
|---|---|
| `goTo(pageIndex)` | Turns to another page, for the links of this one |
| `open` | Whether the reader sees the page, or it is a neighbour |
| `onError(error)` | Tells `onError` of the viewer that the page failed |
| `placeholder(again)` | The number of the page, for while it loads. With a function, also the button to try again, that calls it |

## What the web version has and this one does not

- The corner that lifts to invite to turn.
- `plugins` and `update()`. Here you change the props.
- `preventDefault()` in `onHotspotTap`: a link is never opened for you, and one to `#page` always turns.
- The arrows and the other keys of a keyboard.
- `data-no-turn`: a slider or a map inside a page may lose the finger to the sheet.
- A page that scrolls with the finger on the book: inside a vertical `ScrollView`, vertical moves over it do not scroll.
