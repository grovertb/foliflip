# @foliflip/react-native

React Native component for FoliFlip, a flipbook viewer with a realistic page fold. No native code of its own: the turn runs on the UI thread with Reanimated, and React hears about it only when it starts and when it ends.

> Early version, not on npm yet. The gestures of a single page come from a prototype tried on an Android phone. The package itself was tried on an Android emulator, with one and two pages: it still has to be tried on phones and with screen readers.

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

## Props

The names and the meaning are the ones of [the web](../../docs/options.md): `book`, `baseUrl`, `pageCount`, `pageAspectRatio`, `renderPage`, `initialPageIndex`, `spread`, `direction`, `cover`, `drag`, `tapToTurn`, `motion`, `controls`, `labels`, `onPageChange`, `onHotspotTap`, `onTurnStart`, `onTurnEnd` and `onError`. The ref has `pageIndex`, `next()`, `prev()` and `goTo(pageIndex)`, and the three accept `{ animate: false }`.

What is different:

- Hotspots are included. A link to `#page` turns to that page and gives `href` as `null`. Any other link is for the app to open.
- `baseUrl` has to be a complete address if the images of the book are relative.
- `renderImage` draws the images with another component:

```tsx
<FlipBook book={book} style={{ flex: 1 }} renderImage={(image) => <ExpoImage {...image} />} />
```

## Accessibility

Screen readers find only the visible pages, with their text and their hotspots, and the buttons for the previous and the next page. The page number is adjustable: swipe up or down on it to turn. With `controls={false}`, add your own buttons, because dragging cannot be the only way to turn. With reduced motion, a turn is a short fade.

## Going back

The gesture to go back competes with the one that turns the page. The viewer leaves a margin on each side for the one of Android. On iOS, turn it off in the screen of the book, with `gestureEnabled: false` in React Navigation, and add a button to close it.

## Not there yet

- Zoom.
- PDF files.
- The corner that lifts to invite to turn.
- A book inside a vertical `ScrollView`: vertical moves over the book do not scroll it.
