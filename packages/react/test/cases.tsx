import { FlipBook, type Book, type FlipBookController, type PageSource } from '@foliflip/react';
import { Activity, Suspense, use, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PdfFile } from '@foliflip/pdf';

const style = { height: 600 };

function Counter({ name }: { name: string }) {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{`${name}: ${n}`}</button>;
}

/** The list gets shorter while a later page is open. */
export function Shrink() {
  const [items, setItems] = useState(() => Array.from({ length: 10 }, (_, i) => ({ text: `Item ${i + 1}` })));
  return (
    <>
      <button onClick={() => setItems(items.slice(0, 3))}>Shrink</button>
      <FlipBook style={style} spread="single" initialPageIndex={8} pageCount={items.length} renderPage={(i) => <p>{items[i]!.text}</p>} />
    </>
  );
}

const cache = new Map<number, Promise<string>>();
function Data({ i }: { i: number }) {
  if (!cache.has(i)) cache.set(i, new Promise((done) => setTimeout(() => done(`Data ${i + 1}`), i > 2 ? 400 : 0)));
  return <p>{use(cache.get(i)!)}</p>;
}
/** Pages that wait for data, with no boundary of their own. */
export function Waiting() {
  const book = useRef<FlipBookController>(null);
  return (
    <Suspense fallback={<p>Outer fallback</p>}>
      <button onClick={() => book.current!.goTo(5)}>Go to 6</button>
      <FlipBook ref={book} style={style} spread="single" pageCount={8} renderPage={(i) => <><Counter name={`Count ${i + 1}`} /><Data i={i} /></>} />
    </Suspense>
  );
}

/** The book arrives later. */
export function Late() {
  const [book, setBook] = useState<Book>();
  return (
    <>
      <button onClick={() => setBook({ format: 1, title: 'Late', pages: [{ id: 'a', width: 10, height: 14, blank: true, text: 'Here' }] })}>Load</button>
      <FlipBook style={style} book={book} />
    </>
  );
}

function Effect({ i }: { i: number }) {
  useEffect(() => {
    const w = window as { effects?: number };
    w.effects = (w.effects ?? 0) + 1;
  }, []);
  return <p>{`Page ${i + 1}`}</p>;
}
/** Goes back to the last page read, as soon as it can. */
export function Restore() {
  const book = useRef<FlipBookController>(null);
  useEffect(() => book.current!.goTo(4, { animate: false }), []);
  return <FlipBook ref={book} style={style} spread="single" pageCount={300} renderPage={(i) => <Effect i={i} />} />;
}

export function Hidden() {
  const [shown, setShown] = useState(true);
  return (
    <>
      <button onClick={() => setShown(!shown)}>Toggle</button>
      <Activity mode={shown ? 'visible' : 'hidden'}>
        <FlipBook style={style} spread="single" pageCount={4} renderPage={(i) => <Counter name={`Count ${i + 1}`} />} />
      </Activity>
    </>
  );
}

function Width({ name }: { name: string }) {
  const [width, setWidth] = useState(0);
  const el = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => setWidth(el.current!.offsetWidth), []);
  return <p ref={el}>{`${name} ${width > 0 ? 'has' : 'lost'} its width`}</p>;
}
/** Hidden in the middle of a turn, and with fewer pages when it comes back. */
export function Interrupted() {
  const [shown, setShown] = useState(true);
  const [count, setCount] = useState(8);
  const [told, setTold] = useState(0);
  const book = useRef<FlipBookController>(null);
  return (
    <>
      <button onClick={() => setShown(!shown)}>Toggle</button>
      <button onClick={() => setCount(3)}>Shrink</button>
      <button onClick={() => { book.current!.goTo(5); setTimeout(() => setShown(false), 150); }}>Go and hide</button>
      <output id="told">{told}</output>
      <Activity mode={shown ? 'visible' : 'hidden'}>
        <FlipBook ref={book} style={style} spread="single" pageCount={count} renderPage={(i) => <Width name={`Page ${i + 1}`} />} onPageChange={(e) => setTold(e.pageIndex)} />
      </Activity>
    </>
  );
}

/** Asks for the next pair before there is a viewer. */
export function Early() {
  const book = useRef<FlipBookController>(null);
  const [told, setTold] = useState(-1);
  useEffect(() => book.current!.next(), []);
  return (
    <>
      <output id="told">{told}</output>
      <FlipBook ref={book} style={style} spread="double" initialPageIndex={1} pageCount={12} renderPage={(i) => <p>{i + 1}</p>} onPageChange={(e) => setTold(e.pageIndex)} />
    </>
  );
}

/** A page with a link to another one. */
export function Links() {
  const book = useRef<FlipBookController>(null);
  const [now, setNow] = useState('');
  return (
    <>
      <button onClick={() => setNow(`${book.current!.pageIndex}: ${book.current!.visiblePages}`)}>What is open</button>
      <output id="open">{now}</output>
      <FlipBook ref={book} style={style} spread="double" pageCount={8} renderPage={(i, { goTo }) => <button onClick={() => goTo(3)}>{i ? `Page ${i + 1}` : 'To page 4'}</button>} />
    </>
  );
}

/** Pages drawn without React, that change for others and then for React pages. */
export function Source() {
  const make = (name: string, pageCount: number): PageSource => ({ pageCount, pageAspectRatio: 1, renderPage: (i, element) => void (element.textContent = `${name} ${i + 1}`) });
  const [source, setSource] = useState<PageSource>();
  return (
    <>
      <button onClick={() => setSource(make('First', 4))}>First file</button>
      <button onClick={() => setSource(make('Second', 2))}>Second file</button>
      <FlipBook source={source} style={{ height: 500 }} />
    </>
  );
}

/** A PDF and then another one in the same viewer, as with a list of files. The page brings what opens them. */
export function Pdf() {
  const [name, setName] = useState('links.pdf');
  const [pdf, setPdf] = useState<PdfFile>();
  useEffect(() => {
    const stop = new AbortController();
    (window as unknown as { openPdf: (file: string, signal: AbortSignal) => Promise<PdfFile> }).openPdf(name, stop.signal).then(
      (next) => setPdf((old) => (setTimeout(() => old?.close()), next)),
      (error) => stop.signal.aborted || console.error(error),
    );
    return () => stop.abort();
  }, [name]);
  return (
    <>
      <button onClick={() => setName('links.pdf')}>With links</button>
      <button onClick={() => setName('sample.pdf')}>Without links</button>
      <button onClick={() => setName('other.pdf')}>With others</button>
      <FlipBook source={pdf?.source} spread="single" style={style} />
    </>
  );
}
