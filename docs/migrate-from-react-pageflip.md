# Coming from react-pageflip

[react-pageflip](https://github.com/Nodlik/react-pageflip) wraps [page-flip](migrate-from-page-flip.md), whose guide has the table of every setting. This one has what is different in React.

```sh
npm uninstall react-pageflip
npm install foliflip @foliflip/react
```

## Before

```jsx
import React, { useRef } from 'react';
import HTMLFlipBook from 'react-pageflip';

const Page = React.forwardRef((props, ref) => (
  <div className="demoPage" ref={ref}>
    <h1>Page Header</h1>
    <p>{props.children}</p>
  </div>
));

export function MyBook() {
  const book = useRef();
  return (
    <>
      <button onClick={() => book.current.pageFlip().flipNext()}>Next page</button>
      <HTMLFlipBook width={300} height={500} ref={book} onFlip={(e) => console.log(e.data)}>
        <Page>First text</Page>
        <Page>Second text</Page>
      </HTMLFlipBook>
    </>
  );
}
```

## After

```tsx
import { useRef, type ReactNode } from 'react';
import { FlipBook, type FlipBookController } from '@foliflip/react';
import 'foliflip/style.css';

const Page = ({ children }: { children: ReactNode }) => (
  <div className="demoPage">
    <h1>Page Header</h1>
    <p>{children}</p>
  </div>
);

const pages = ['First text', 'Second text'];

export function MyBook() {
  const book = useRef<FlipBookController>(null);
  return (
    <>
      <button onClick={() => book.current?.next()}>Next page</button>
      <FlipBook
        ref={book}
        style={{ height: 576 }}
        pageCount={pages.length}
        pageAspectRatio={300 / 500}
        cover={false}
        tapToTurn
        renderPage={(i) => <Page>{pages[i]}</Page>}
        onPageChange={(e) => console.log(e.pageIndex)}
      />
    </>
  );
}
```

## What changes

| react-pageflip | FoliFlip |
|---|---|
| Pages as children | `pageCount` and `renderPage` |
| `React.forwardRef` in every page | Not needed |
| `ref.current.pageFlip().flipNext()` | `ref.current?.next()` |
| `ref.current.pageFlip().getCurrentPageIndex()` | `ref.current?.pageIndex`, and `visiblePages` for both of a pair |
| `width`, `height` | `pageAspectRatio`, and a height in `style` or `className`: add 76 px for the buttons and the margin |
| `onFlip`, with `e.data` | `onPageChange`, with `e.pageIndex` |
| `onChangeState` | `onTurnStart` and `onTurnEnd` |
| `renderOnlyPageLengthChange` | Not needed: pages update like any component, without starting the book again |

- `cover={false}` and `tapToTurn` keep the old behavior. Try without them.
- react-pageflip gave each page the size of the sheet. Now your CSS does it: `.demoPage { box-sizing: border-box; height: 100% }`.
- Do you have the pages as children already? `const pages = Children.toArray(children)` and `renderPage={(i) => pages[i]}`.
- A page can turn to another one, as in an index: `renderPage={(i, { goTo }) => …}`.
- Pages far from the open one are unmounted and lose their state. Keep an order or a form above `FlipBook`.
- In Next.js the server sends every page, and they can be read without JavaScript.

## When to stay

If you need hard covers, your own duration or shadow, or a React older than 18.
