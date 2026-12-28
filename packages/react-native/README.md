# @foliflip/react-native

React Native component for FoliFlip, a flipbook viewer with a realistic page fold. No native code of its own: the turn runs on the UI thread with Reanimated, and React hears about it only when it starts and when it ends.

> Early version, not on npm yet. Tried on two Android phones, at 60 and 120 Hz, with one and two pages, right to left, with zoom and, on one of them, with TalkBack. It still has to be tried on an iPhone and on a slower phone.

React Native 0.80 or later, with the new architecture and React 19.

```sh
npm install @foliflip/react-native react-native-reanimated react-native-worklets react-native-gesture-handler
```

Choose the versions of Reanimated and Worklets that [go with your React Native](https://docs.swmansion.com/react-native-reanimated/docs/guides/compatibility/), and put `react-native-worklets/plugin` last in the plugins of `babel.config.js`.

```tsx
import { FlipBook, type Book, type FlipBookController } from '@foliflip/react-native';
import { useRef } from 'react';
import { Button, Linking } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

export function Catalogue({ book }: { book?: Book }) {
  const viewer = useRef<FlipBookController>(null);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <FlipBook
        ref={viewer}
        book={book}
        baseUrl="https://example.com/catalogue/book.json"
        style={{ flex: 1 }}
        onHotspotTap={({ href }) => href && Linking.openURL(href)}
      />
      <Button title="Cover" onPress={() => viewer.current?.goTo(0)} />
    </GestureHandlerRootView>
  );
}
```

`FlipBook` needs a height and a `GestureHandlerRootView` above it. The [JSON of a book](../../docs/books.md) is the same as on the web. `book` can be `undefined` while it loads; then keep the same object between renders.

## Live pages

```tsx
import { FlipBook } from '@foliflip/react-native';
import { Text } from 'react-native';

export const Story = () => (
  <FlipBook style={{ flex: 1 }} pageCount={12} pageAspectRatio={0.75} renderPage={(i) => <Text>Page {i + 1}</Text>} />
);
```

A page keeps its state while it is mounted: the open ones and their neighbours, 6 at most. Keep what must survive, such as an order, above `FlipBook`. A drag that starts on a `Pressable` turns the page and does not press it.

[A whole app](../../examples/react-native/App.tsx), with buttons in its pages. `node scripts/try-react-native.mjs` creates it, after `pnpm build`.

## Zoom

Pinch, double tap and two buttons, up to 4 times. While enlarged, one finger moves the book and never turns a page, and what the pages hold still answers. A double tap on a hotspot or a button of a page does not zoom, so they answer at once. Asking for another page goes back to the normal size. Turn it off with `zoom={false}`.

Above 1.5 times, the page in the middle gets its largest image, and lets it go afterwards. Give it one of 2160 pixels with `"use": "zoom"`, so that it is not used before. What `renderPage` returns is only scaled: `renderZoom(pageIndex)` can give a sharper version, shown over it.

With `tapToTurn`, a double tap does not zoom. The names of the buttons are `labels.zoomIn` and `labels.zoomOut`.

## Props

The names and the meaning are the ones of [the web](../../docs/options.md): `book`, `baseUrl`, `pageCount`, `pageAspectRatio`, `renderPage`, `initialPageIndex`, `spread`, `direction`, `cover`, `drag`, `tapToTurn`, `motion`, `controls`, `labels`, `onPageChange`, `onHotspotTap`, `onTurnStart`, `onTurnEnd` and `onError`. The ref has `pageIndex`, `visiblePages`, `next()`, `prev()` and `goTo(pageIndex)`, and the three accept `{ animate: false }`.

What is different:

- Hotspots are included. A link to `#page` turns to that page and gives `href` as `null`. Any other link is for the app to open.
- Zoom is included, with the `zoom` prop. There are no `plugins`.
- `renderPage` and `renderZoom` return what to show. They also get `open`, `onError` and `placeholder`, for [pages that load something](../../docs/react-native.md#what-renderpage-gets).
- `baseUrl` has to be a complete address if the images of the book are relative.
- A page shows its number until its image arrives, and a button to try again if it fails. Its text is `labels.retry`.
- `renderImage` draws the images with another component, that gets `source`, `style`, `onLoad` and `onError`:

```tsx
<FlipBook book={book} style={{ flex: 1 }} renderImage={(image) => <ExpoImage {...image} />} />
```

## Accessibility

Screen readers find only the visible pages, each with its name, its text and its hotspots, and the buttons to turn and to zoom. While one is on, `spread="auto"` shows one page, because two are too small for some. A link to another page takes the screen reader to the name of that page. The page number is adjustable: swipe up or down on it to turn. After a turn with a button or from the app, the new page number is announced. With `controls={false}`, add your own buttons, because dragging cannot be the only way to turn. With reduced motion, a turn is a short fade and the zoom does not glide.

## Going back

The gesture to go back competes with the one that turns the page. The viewer leaves a margin on each side for the one of Android. On iOS, turn it off in the screen of the book, with `gestureEnabled: false` in React Navigation, and add a button to close it.

## PDF files

They open with [a package apart](../react-native-pdf/README.md), that has native code.

## Not there yet

- The corner that lifts to invite to turn.
- A book inside a vertical `ScrollView`: vertical moves over the book do not scroll it.
