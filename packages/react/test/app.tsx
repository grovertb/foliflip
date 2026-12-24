import { FlipBook, type Book, type FlipBookController } from '@foliflip/react';
import { hotspots } from 'foliflip/hotspots';
import { createContext, useContext, useRef, useState } from 'react';

const Price = createContext(0);
const plugins = [hotspots()];

function Page({ number, word }: { number: number; word: string }) {
  const price = useContext(Price);
  const [count, setCount] = useState(0);
  return (
    <div>
      <p>{`${word} ${number}, S/ ${price}`}</p>
      <button onClick={() => setCount(count + 1)}>{`Add ${number}: ${count}`}</button>
    </div>
  );
}

/** Pages made of components. Everything is inline on purpose, as people write it. */
export function Live() {
  const [price, setPrice] = useState(4);
  const [word, setWord] = useState('Page');
  const [shown, setShown] = useState(true);
  const [events, setEvents] = useState<string[]>([]);
  const book = useRef<FlipBookController>(null);
  const add = (e: string) => setEvents((all) => [...all, e]);
  return (
    <Price.Provider value={price}>
      <button onClick={() => setPrice(price + 1)}>Raise</button>
      <button onClick={() => setWord('Sheet')}>Rename</button>
      <button onClick={() => setShown(!shown)}>Toggle</button>
      <button onClick={() => book.current?.goTo(5)}>Go to 6</button>
      <output id="events">{events.join(' ')}</output>
      {shown && (
        <FlipBook
          ref={book}
          style={{ height: 600 }}
          pageCount={8}
          labels={{ next: 'Siguiente' }}
          renderPage={(i) => <Page number={i + 1} word={word} />}
          onPageChange={(e) => add(`${price}:${e.pageIndex}`)}
        />
      )}
    </Price.Provider>
  );
}

const catalogue = (alt: string): Book => ({
  format: 1,
  title: 'Catalogue',
  pages: Array.from({ length: 5 }, (_, i) => ({
    id: `p${i + 1}`,
    width: 1000,
    height: 1400,
    alt: `${alt} ${i + 1}`,
    text: `Text ${i + 1}`,
    images: [320, 1080].map((width) => ({ width, src: `${i + 1}-${width}.svg` })),
    hotspots: [{ id: 'a', x: 0.1, y: 0.1, w: 0.4, h: 0.1, label: `Product ${i + 1}`, data: { sku: i } }, { id: 'b', x: 0.1, y: 0.5, w: 0.4, h: 0.1, label: `Shop ${i + 1}`, href: `shop/${i + 1}` }],
  })),
});
const first = catalogue('Picture');
const second = catalogue('Photo');

export function Json() {
  const [tapped, setTapped] = useState('');
  const [book, setBook] = useState(first);
  return (
    <>
      <button onClick={() => setBook(second)}>Change</button>
      <output id="tapped">{tapped}</output>
      <FlipBook style={{ height: 600 }} book={book} baseUrl="/react/img/book.json" plugins={plugins} onHotspotTap={(e) => setTapped(`${e.hotspot.id} ${e.pageIndex}`)} />
    </>
  );
}
