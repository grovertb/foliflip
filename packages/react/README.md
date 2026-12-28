# @foliflip/react

React component for [FoliFlip](https://github.com/grovertb/foliflip/blob/main/README.md), a flipbook viewer with a realistic page fold. React 18 or later.

```sh
npm install foliflip @foliflip/react
```

```tsx
'use client';

import { FlipBook, type FlipBookController } from '@foliflip/react';
import 'foliflip/style.css';
import { useRef } from 'react';

export function Catalogue() {
  const viewer = useRef<FlipBookController>(null);
  return (
    <>
      <FlipBook ref={viewer} style={{ height: '80vh' }} pageCount={12} renderPage={(i) => <h2>Page {i + 1}</h2>} />
      <button onClick={() => viewer.current?.goTo(0)}>Cover</button>
    </>
  );
}
```

The ref has `next()`, `prev()`, `goTo()`, `pageIndex` and `visiblePages`. A page can also turn to another one: `renderPage={(i, { goTo }) => <button onClick={() => goTo(4)}>See page 5</button>}`.

Pages can use state and context. Those far from the open one are unmounted, so keep what must survive, such as an order, above `FlipBook`.

## A book from a JSON file

```tsx
import { FlipBook, type Book } from '@foliflip/react';
import { hotspots } from 'foliflip/hotspots';
import 'foliflip/style.css';

const plugins = [hotspots()];

export const Shop = ({ book, add }: { book?: Book; add: (data: unknown) => void }) => (
  <FlipBook book={book} baseUrl="/catalogue/book.json" plugins={plugins} onHotspotTap={(e) => add(e.hotspot.data)} style={{ height: '80vh' }} />
);
```

Keep the same `book` object between renders: a new one loads its images again and drops the sheet that is turning. Create it outside the component, or with `useMemo`. It can be `undefined` while it loads. `plugins` is only read when the viewer is created.

A bad book throws a `BookError`, that an error boundary catches. To check it before, call `parseBook`, that is exported here too. In a server component, import both from `foliflip`.

## A PDF

`openPdf`, from [`@foliflip/pdf`](https://github.com/grovertb/foliflip/blob/main/packages/pdf/README.md), gives a `source`:

```tsx
const [pdf, setPdf] = useState<PdfFile>();

useEffect(() => {
  const stop = new AbortController();
  let open: PdfFile | undefined;
  openPdf(file, { ...paths, signal: stop.signal }).then(
    (it) => setPdf((open = it)),
    (error) => stop.signal.aborted || report(error),
  );
  return () => {
    stop.abort();
    setPdf(undefined); // the viewer goes before its file
    open?.close();
  };
}, [file]);

<div style={{ height: '80vh' }}>{pdf && <FlipBook source={pdf.source} plugins={plugins} style={{ height: '100%' }} />}</div>;
```

If `source` changes while the component stays, the open page number is kept. Here each file has a new component, so it starts at the cover.

## Next.js

The server sends every page in order, so they can be read without JavaScript. Functions such as `renderPage` and `plugins` must be passed from a file with `'use client'`; a `book` can come from a server component.
