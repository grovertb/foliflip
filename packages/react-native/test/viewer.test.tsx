import { createRef, useEffect, useState } from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { FlipBook, type Book, type FlipBookController, type FlipBookProps } from '../src/index.tsx';
import { calm, pending, Platform, play, reader, said, sent } from './native.tsx';

beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});

const is = (node: ReactTestInstance, type: string) => String(node.type) === type;

const book: Book = {
  format: 1,
  title: 'Tools',
  pages: Array.from({ length: 12 }, (_, i) => ({
    id: `p${i + 1}`, width: 1000, height: 1400, alt: `Drills ${i + 1}`,
    images: [{ width: 320, src: `${i + 1}-320.webp` }, { width: 1080, src: `${i + 1}-1080.webp` }, { width: 2160, src: `${i + 1}-2160.webp`, use: 'zoom' }],
    hotspots: i ? undefined : [
      { id: 'jump', label: 'Go to page 9', x: 0, y: 0, w: 0.5, h: 0.5, href: '#p9' },
      { id: 'link', label: 'Shop', x: 0.5, y: 0, w: 0.5, h: 0.5, href: 'shop?id=1' },
    ],
  })),
};

function open(props: FlipBookProps, width = 348) {
  const ref = createRef<FlipBookController>();
  const log: string[] = [];
  const all: FlipBookProps = {
    onTurnStart: (e) => log.push(`start ${e.from} ${e.to}`),
    onTurnEnd: (e) => log.push(`end ${e.pageIndex} ${e.completed}`),
    onPageChange: (e) => log.push(`page ${e.pageIndex} [${e.visiblePages}]`),
    ...props,
  };
  let tree!: ReactTestRenderer;
  // The stage starts 10 points to the right and 20 down.
  const createNodeMock = ({ props }: { props: { accessibilityLabel?: string } }) => ({ name: props.accessibilityLabel, measure: (tell: (...box: number[]) => void) => tell(0, 0, width, 700, 10, 20) });
  act(() => void (tree = create(<FlipBook ref={ref} {...all} />, { createNodeMock: createNodeMock as never })));
  const resize = (width: number) => act(() => tree.root.findAll((n) => is(n, 'View') && n.props.onLayout)[0]!.props.onLayout({ nativeEvent: { layout: { width, height: 700 } } }));
  resize(width);
  const by = (label: string) => tree.root.find((n) => is(n, 'Pressable') && n.props.accessibilityLabel === label);
  return {
    ref, log, tree, resize, by,
    press: (label: string) => act(() => by(label).props.onPress()),
    wait: () => act(() => play(1.2)),
    update: (more: FlipBookProps) => act(() => tree.update(<FlipBook ref={ref} {...all} {...more} />)),
    texts: () => tree.root.findAll((n) => is(n, 'Text')).map((n) => n.children.join('')).filter((text) => text.startsWith('Page')),
  };
}
const live = (extra: FlipBookProps = {}): FlipBookProps => ({ pageCount: 300, renderPage: (i) => <b>{`#${i}`}</b>, ...extra });
const mounted = (tree: ReactTestRenderer) => tree.root.findAll((n) => is(n, 'b')).map((n) => Number(n.children[0]!.toString().slice(1)));

let born = 0;
/** Shows a number that changes when it loses its state. */
const Alive = () => <i>{String(useState(() => ++born)[0])}</i>;
const alive = (tree: ReactTestRenderer) => tree.root.find((n) => is(n, 'i')).children[0];

describe('FlipBook', () => {
  it('turns with the buttons and tells the app in order', () => {
    const v = open(live());
    expect(v.texts()).toEqual(['Page 1 of 300']);
    expect(v.by('Previous page').props.accessibilityState).toEqual({ disabled: true });
    v.press('Next page');
    v.wait();
    expect(v.log).toEqual(['start 0 1', 'end 1 true', 'page 1 [1]']);
    expect([v.ref.current!.pageIndex, v.texts()]).toEqual([1, ['Page 2 of 300']]);
  });
  it('mounts a page that is far before turning to it, and 6 at most', () => {
    const v = open(live({ spread: 'double' }), 800);
    expect(mounted(v.tree)).toEqual([0, 1, 2]);
    act(() => v.ref.current!.goTo(100));
    expect(mounted(v.tree)).toEqual([0, 99, 100]);
    v.wait();
    expect(mounted(v.tree)).toEqual([97, 98, 99, 100, 101, 102]);
    expect(v.log).toEqual(['start 0 100', 'end 100 true', 'page 100 [99,100]']);
    act(() => v.ref.current!.goTo(3, { animate: false }));
    expect(mounted(v.tree)).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it('keeps the page and what it holds when the size changes', () => {
    const v = open({ pageCount: 300, initialPageIndex: 4, renderPage: (i) => i === 4 && <Alive /> });
    const before = alive(v.tree);
    v.resize(1200);
    expect(v.texts()).toEqual(['Pages 4 and 5 of 300']);
    expect([v.ref.current!.pageIndex, alive(v.tree)]).toEqual([4, before]);
    expect(v.log).toEqual(['page 4 [3,4]']);
  });
  it('keeps what the pages hold when the app hides it', () => {
    const v = open({ pageCount: 3, renderPage: (i) => i === 0 && <Alive /> });
    const before = alive(v.tree);
    v.resize(0);
    v.resize(348);
    expect(alive(v.tree)).toBe(before);
  });
  it('answers in order what is asked for at once', () => {
    const v = open(live());
    act(() => {
      v.ref.current!.goTo(50);
      v.ref.current!.goTo(1);
    });
    v.wait();
    expect(v.ref.current!.pageIndex).toBe(1);
    act(() => {
      v.ref.current!.goTo(50, { animate: false });
      v.ref.current!.next({ animate: false });
    });
    expect(v.ref.current!.pageIndex).toBe(51);
    v.press('Next page'); // and nothing is left waiting
    v.wait();
    expect(v.ref.current!.pageIndex).toBe(52);
  });
  it('mounts the page asked for when another sheet is in the air', () => {
    const v = open(live({ initialPageIndex: 5 }));
    v.press('Next page');
    act(() => v.ref.current!.goTo(4));
    expect(mounted(v.tree)).toEqual([4, 6]);
    v.wait();
    expect(v.log.slice(-2)).toEqual(['end 4 true', 'page 4 [4]']);
  });
  it('waits for the book, at the page asked for meanwhile', () => {
    const v = open({ book: undefined });
    expect(v.texts()).toEqual([]);
    act(() => v.ref.current!.goTo(3));
    v.update({ book });
    expect(v.texts()).toEqual(['Page 4 of 12']);
  });
  it('answers the hotspots, and follows the links of the book', () => {
    const taps: unknown[] = [];
    const v = open({ book, baseUrl: 'https://a.pe/c/book.json', onHotspotTap: (e) => taps.push([e.hotspot.id, e.pageIndex, e.href]) });
    v.press('Shop');
    v.press('Go to page 9');
    v.press('Shop'); // the sheet is in the air
    v.wait();
    expect(taps).toEqual([['link', 0, 'https://a.pe/c/shop?id=1'], ['jump', 0, null]]);
    expect(v.ref.current!.pageIndex).toBe(8);
  });
  it('shows the small image and the good one, and says when one fails', () => {
    const errors: string[] = [];
    const v = open({ book, baseUrl: 'https://a.pe/c/', onError: (e) => errors.push(`${e.pageIndex} ${(e.error as Error).message}`) });
    const images = v.tree.root.findAll((n) => is(n, 'Image'));
    expect(images.slice(0, 2).map((n) => n.props.source.uri)).toEqual(['https://a.pe/c/1-320.webp', 'https://a.pe/c/1-1080.webp']);
    images[1]!.props.onError();
    expect(errors).toEqual(['0 foliflip: could not load an image of page 1: https://a.pe/c/1-1080.webp']);
  });
  it('leaves only the visible pages to screen readers', () => {
    const v = open(live({ initialPageIndex: 3 }), 1200);
    const shown = v.tree.root.findAll((n) => is(n, 'Animated.View') && n.props.importantForAccessibility === 'auto');
    expect(shown.flatMap((n) => n.findAll((c) => is(c, 'b'))).map((n) => n.children[0])).toEqual(['#3', '#4']);
  });
  it('names every page before what it holds, in reading order', () => {
    const v = open(live({ initialPageIndex: 3, spread: 'double', direction: 'rtl' }), 1200);
    const shown = v.tree.root.findAll((n) => is(n, 'Animated.View') && n.props.importantForAccessibility === 'auto');
    const read = shown.flatMap((n) => n.findAll((c) => is(c, 'b') || (is(c, 'View') && c.props.accessible))).map((n) => n.props.accessibilityLabel ?? n.children[0]);
    expect(read).toEqual(['Page 4 of 300', '#3', 'Page 5 of 300', '#4']);
  });
  it('shows one page while a screen reader is on, unless the app wants two', async () => {
    reader.listeners.clear();
    reader.now = true;
    const v = open(live({ initialPageIndex: 3 }), 1200);
    await act(async () => {});
    reader.now = false;
    expect([v.texts(), v.ref.current!.visiblePages]).toEqual([['Page 4 of 300'], [3]]);
    v.update({ spread: 'double' });
    expect(v.texts()).toEqual(['Pages 4 and 5 of 300']);
    v.update({ spread: 'auto' });
    act(() => reader.listeners.forEach((tell) => tell(false)));
    expect(v.ref.current!.visiblePages).toEqual([3, 4]);
    act(() => v.tree.unmount());
    expect(reader.listeners.size).toBe(0);
  });
  it('makes the first of two pages the tallest, that Android reads first', () => {
    for (const direction of ['ltr', 'rtl'] as const) {
      for (const cover of [true, false]) {
        const v = open(live({ initialPageIndex: 4, spread: 'double', direction, cover }), 1200);
        const shown = v.tree.root.findAll((n) => is(n, 'Animated.View') && n.props.importantForAccessibility === 'auto');
        const [first, second] = shown.map((n) => n.props.style[1].height);
        expect(first - second).toBe(1);
      }
    }
  });
  it('sends the screen reader to the name of the page that a link leads to, and only then', () => {
    const v = open({ book });
    const region = () => v.tree.root.find((n) => is(n, 'View') && n.props.accessibilityRole === 'adjustable').props.accessibilityLiveRegion;
    sent.length = 0;
    v.press('Go to page 9');
    expect(sent).toEqual([]);
    v.wait();
    expect(sent).toMatchObject([{ name: 'Page 9 of 12' }]);
    // Its number is not told too, nor told again before the next one is there.
    act(() => v.ref.current!.goTo(3));
    expect(region()).toBe('none');
    v.wait();
    expect(region()).toBe('polite');
    v.press('Next page');
    v.wait();
    act(() => v.ref.current!.goTo(3));
    v.wait();
    expect([sent.length, region()]).toEqual([1, 'polite']);
  });
  it('sends it to the page of the link when two are open, also if it was already there', () => {
    let to = 4;
    const v = open(live({ initialPageIndex: 3, spread: 'double', renderPage: (i, { goTo }) => <u onClick={() => goTo(to)}>{i}</u> }), 1200);
    const link = (page: number) => act(() => v.tree.root.findAll((n) => is(n, 'u') && n.props.children === page)[0]!.props.onClick());
    sent.length = 0;
    link(3);
    v.wait();
    to = 8;
    link(4);
    v.wait();
    expect(sent).toMatchObject([{ name: 'Page 5 of 300' }, { name: 'Page 9 of 300' }]);
    // A link to its own page, or to none.
    link(8);
    to = NaN;
    link(8);
    v.wait();
    expect(sent.length).toBe(2);
  });
  it('waits for the last link, and for one whose page is no longer open', () => {
    const links: Record<number, (page: number) => void> = {};
    const v = open(live({ renderPage: (i, { goTo }) => (links[i] = goTo, <u>{i}</u>) }));
    sent.length = 0;
    act(() => links[0]!(8));
    act(() => play(0.2));
    act(() => links[0]!(5));
    v.wait();
    expect(sent).toMatchObject([{ name: 'Page 6 of 300' }]);
    act(() => links[0]!(9));
    expect(sent.length).toBe(1);
    v.wait();
    expect(sent[1]).toMatchObject({ name: 'Page 10 of 300' });
  });
  describe('with a bad network', () => {
    const images = (v: ReturnType<typeof open>, page: number) => v.tree.root.findAll((n) => is(n, 'Image') && n.props.source.uri.startsWith(`${page}-`)).map((n) => n.props);
    const buttons = (v: ReturnType<typeof open>) => v.tree.root.findAll((n) => is(n, 'Text') && n.children[0] === 'Try again').length;
    const numbers = (v: ReturnType<typeof open>) => v.tree.root.findAll((n) => is(n, 'Text') && n.props.style.fontSize === 28).map((n) => n.children[0]);
    const again = (v: ReturnType<typeof open>) => act(() => v.tree.root.find((n) => is(n, 'Pressable') && n.findAll((c) => c.children[0] === 'Try again').length > 0).props.onPress());

    it('shows the number of the page until an image arrives', () => {
      const v = open({ book });
      expect(numbers(v)).toEqual(['1', '2']);
      act(() => images(v, 1)[0]!.onLoad());
      expect([numbers(v), buttons(v)]).toEqual([['2'], 0]);
    });
    it('gives a button to try again, and tells the app every time', () => {
      const onError = vi.fn();
      const v = open({ book, onError });
      act(() => images(v, 1)[0]!.onError());
      expect(buttons(v)).toBe(0); // the good one may still come
      act(() => images(v, 1)[1]!.onError());
      expect([buttons(v), numbers(v)]).toEqual([1, ['1', '2']]);
      sent.length = 0;
      again(v);
      // The button goes away, and a screen reader would lose its place.
      expect([buttons(v), sent]).toMatchObject([0, [{ name: 'Page 1 of 12' }]]);
      act(() => images(v, 1)[1]!.onError());
      expect([buttons(v), onError.mock.calls.length]).toEqual([1, 3]);
      again(v);
      act(() => images(v, 1)[1]!.onLoad());
      expect([buttons(v), numbers(v)]).toEqual([0, ['2']]);
    });
    it('gives the button also if the small image fails after the good one', () => {
      const v = open({ book, onError: () => {} });
      act(() => images(v, 1)[1]!.onError());
      act(() => images(v, 1)[0]!.onError());
      expect(buttons(v)).toBe(1);
      again(v);
      expect(buttons(v)).toBe(0);
    });
    it('keeps the button if the image for zoom fails too', () => {
      const v = open({ book, onError: () => {} });
      v.press('Zoom in');
      v.wait();
      act(() => images(v, 1)[1]!.onError());
      act(() => images(v, 1)[2]!.onError());
      expect(buttons(v)).toBe(1);
    });
    it('asks again for all of them, also the one for zoom', () => {
      const asked: string[] = [];
      const Probe = ({ uri }: { uri: string }) => {
        useEffect(() => void asked.push(uri.split('/').pop()!), []);
        return null;
      };
      const calls = new Map<string, () => void>();
      const v = open({ book, onError: () => {}, renderImage: ({ source, onError }) => (calls.set(source.uri, onError), <Probe uri={source.uri} />) });
      v.press('Zoom in');
      v.wait();
      const mine = asked.filter((name) => name.startsWith('1-'));
      expect(mine).toHaveLength(3);
      for (const name of mine.slice(1)) act(() => [...calls].find(([uri]) => uri.endsWith(name))![1]());
      asked.length = 0;
      again(v);
      expect(asked.sort()).toEqual(mine.sort());
    });
    it('has no button when only the image for zoom fails', () => {
      const v = open({ book, onError: () => {} });
      v.press('Zoom in');
      v.wait();
      act(() => images(v, 1)[2]!.onError());
      expect(buttons(v)).toBe(0);
    });
    it('tries again by itself in any order of failure', () => {
      const v = open({ book, onError: () => {} });
      act(() => images(v, 2)[1]!.onError());
      act(() => images(v, 2)[0]!.onError());
      expect(buttons(v)).toBe(1); // under the open page
      v.press('Next page');
      v.wait();
      expect(buttons(v)).toBe(0);
    });
    it('tries again by itself when the reader gets to a page that failed before', () => {
      const v = open({ book, onError: () => {} });
      act(() => images(v, 2)[1]!.onError());
      expect(buttons(v)).toBe(1); // under the open page
      v.press('Next page');
      v.wait();
      expect(buttons(v)).toBe(0);
      act(() => images(v, 2)[1]!.onError());
      expect(buttons(v)).toBe(1);
    });
    it('forgets it with another book', () => {
      const v = open({ book, onError: () => {} });
      act(() => images(v, 1)[1]!.onError());
      v.update({ book, baseUrl: 'https://a.pe/' });
      expect(buttons(v)).toBe(0);
    });
  });
  describe('short and long books', () => {
    it('is empty without pages, and its methods do nothing', () => {
      const v = open(live({ pageCount: 0 }), 1200);
      act(() => v.ref.current!.next());
      act(() => v.ref.current!.prev());
      v.wait();
      expect([mounted(v.tree), v.texts(), v.ref.current!.visiblePages, v.log]).toEqual([[], [], [], []]);
    });
    it('stays on the only page', () => {
      for (const width of [348, 1200]) {
        const v = open(live({ pageCount: 1 }), width);
        v.press('Next page');
        v.press('Previous page');
        act(() => v.ref.current!.goTo(9));
        v.wait();
        expect([mounted(v.tree), v.texts(), v.log]).toEqual([[0], ['Page 1 of 1'], []]);
      }
    });
    it('turns the only sheet of two pages', () => {
      for (const [width, cover, seen] of [[348, true, [1]], [1200, true, [1]], [1200, false, [0, 1]]] as const) {
        const v = open(live({ pageCount: 2, cover }), width);
        v.press('Next page');
        v.wait();
        v.press('Next page');
        v.wait();
        expect([mounted(v.tree), v.ref.current!.visiblePages]).toEqual([[0, 1], seen]);
      }
    });
    it('goes through 500 pages with 6 mounted at most', () => {
      for (const [width, most] of [[348, 3], [1200, 6]] as const) {
        const v = open(live({ pageCount: 500 }), width);
        let top = 0;
        const count = () => (top = Math.max(top, mounted(v.tree).length));
        for (const page of [499, 0, 250, 251, 252, 253, 100, 101]) {
          act(() => v.ref.current!.goTo(page));
          count();
          act(() => play(0.3));
          count();
          v.wait();
          count();
          expect(v.ref.current!.visiblePages).toContain(page);
        }
        expect(top).toBe(most);
      }
    });
  });
  it('takes another book while it is open, also in the middle of a turn', () => {
    const v = open({ book, initialPageIndex: 9 });
    v.press('Next page');
    act(() => play(0.2));
    v.update({ book: { ...book, title: 'Paints', pages: book.pages.slice(0, 3).map((it) => ({ ...it, hotspots: undefined })) } });
    v.wait();
    expect([v.ref.current!.pageIndex, v.texts(), pending()]).toEqual([2, ['Page 3 of 3'], 0]);
    v.press('Previous page');
    v.wait();
    expect(v.texts()).toEqual(['Page 2 of 3']);
    v.update({ book: undefined });
    expect(v.texts()).toEqual([]);
    v.update({ book });
    expect(v.texts()).toEqual(['Page 2 of 12']);
  });
  it('gives goTo to the pages, for their links', () => {
    const v = open(live({ renderPage: (i, { goTo }) => <u onClick={() => goTo(7, { animate: false })}>{i}</u> }));
    act(() => v.tree.root.findAll((n) => is(n, 'u'))[0]!.props.onClick());
    expect(v.ref.current!.pageIndex).toBe(7);
  });
  it('gives the pages what the images of a book have: a number, a button to try again and onError', () => {
    const errors: unknown[] = [];
    const again = vi.fn();
    const v = open(live({ onError: (e) => errors.push(e), renderPage: (i, { open, onError, placeholder }) => <u onClick={() => onError('lost')}>{open && placeholder(i ? again : undefined)}</u> }));
    const texts = () => v.tree.root.findAll((n) => is(n, 'u')).flatMap((u) => u.findAll((n) => is(n, 'Text')).map((n) => n.props.children));
    expect(texts()).toEqual([1]);
    v.press('Next page');
    v.wait();
    expect(texts()).toEqual([2, 'Try again']);
    act(() => v.tree.root.findAll((n) => is(n, 'Pressable') && n.findAll((t) => t.props.children === 'Try again').length > 0)[0]!.props.onPress());
    act(() => v.tree.root.findAll((n) => is(n, 'u'))[1]!.props.onClick());
    expect([again.mock.calls.length, errors]).toEqual([1, [{ error: 'lost', pageIndex: 1 }]]);
  });
  it('shows renderZoom over the enlarged page, without taking its touches', () => {
    const v = open(live({ renderZoom: (i) => <i>{i}</i> }));
    const large = () => v.tree.root.findAll((n) => is(n, 'i'));
    expect(large()).toEqual([]);
    v.press('Zoom in');
    v.wait();
    expect(large().map((n) => [n.props.children, n.parent!.props.pointerEvents])).toEqual([[0, 'none']]);
    v.press('Zoom out');
    v.wait();
    expect(large()).toEqual([]);
  });
  it('enlarges with the buttons, that say when they reach their limit', () => {
    const v = open(live({ labels: { zoomIn: 'Acercar' } }));
    const off = () => ['Zoom out', 'Acercar'].map((label) => v.by(label).props.accessibilityState.disabled);
    expect(off()).toEqual([true, false]);
    v.press('Acercar');
    v.wait();
    expect(off()).toEqual([false, false]);
    v.press('Acercar');
    v.wait();
    expect(off()).toEqual([false, true]);
    v.press('Next page');
    v.wait();
    expect([off(), v.ref.current!.pageIndex]).toEqual([[true, false], 1]);
    v.update({ zoom: false });
    expect(v.tree.root.findAll((n) => is(n, 'Pressable'))).toHaveLength(2);
  });
  it('goes back to the normal size when the zoom is turned off', () => {
    const v = open(live());
    v.press('Zoom in');
    v.wait();
    v.update({ zoom: false });
    v.wait();
    v.update({ zoom: true });
    expect(v.by('Zoom out').props.accessibilityState).toEqual({ disabled: true });
  });
  it('asks for the largest image of the enlarged page only, over the normal one, and lets it go', () => {
    const errors: number[] = [];
    const v = open({ book, onError: (e) => errors.push(e.pageIndex) });
    const large = () => v.tree.root.findAll((n) => is(n, 'Image') && n.props.source.uri.includes('2160'));
    expect(large()).toEqual([]);
    v.press('Zoom in');
    v.wait();
    expect(large().map((n) => n.props.source.uri)).toEqual(['1-2160.webp']);
    // Its view has the size of the image, to be decoded whole: 2160 pixels at 3 for each point.
    const box = v.tree.root.findAll((n) => is(n, 'View') && n.props.style?.[1]?.width === 720)[0]!;
    expect(box.props.style[1]).toMatchObject({ height: 1008, transform: [{ scale: 300 / 720 }] });
    large()[0]!.props.onError();
    expect(errors).toEqual([0]);
    expect(v.tree.root.findAll((n) => is(n, 'Image') && n.props.source.uri === '1-1080.webp')).toHaveLength(1);
    v.press('Zoom out');
    v.wait();
    expect(large()).toEqual([]);
  });
  it('enlarges with a double tap on the paper, but not with tapToTurn', () => {
    const v = open(live());
    const stage = () => v.tree.root.findAll((n) => is(n, 'View') && n.props.onLayout)[0]!.props;
    const tap = (timestamp: number) => act(() => {
      const at = (time: number) => ({ nativeEvent: { pageX: 110, pageY: 220, timestamp: time } });
      stage().onResponderGrant(at(timestamp));
      stage().onResponderRelease(at(timestamp + 50));
    });
    const reduced = () => v.by('Zoom out').props.accessibilityState.disabled;
    expect(stage().onStartShouldSetResponder()).toBe(true);
    tap(1000);
    tap(2000);
    expect(reduced()).toBe(true);
    tap(2200);
    v.wait();
    expect(reduced()).toBe(false);
    v.update({ tapToTurn: true });
    expect(stage().onStartShouldSetResponder()).toBe(false);
  });
  it('announces on iOS the page that was asked for, once', () => {
    said.length = 0;
    const v = open(live());
    v.press('Next page');
    v.wait();
    expect(said).toEqual([]); // Android has its live region
    Platform.OS = 'ios';
    v.press('Next page');
    v.wait();
    act(() => v.ref.current!.goTo(9, { animate: false }));
    v.resize(1200); // nobody asked for this one
    Platform.OS = 'android';
    expect(said).toEqual(['Page 3 of 300', 'Page 10 of 300']);
  });
  it('announces on Android too when there is no page number', () => {
    said.length = 0;
    const v = open(live({ controls: false }));
    act(() => v.ref.current!.next());
    v.wait();
    expect(said).toEqual(['Page 2 of 300']);
  });
  it('follows the setting of reduced motion while the app is open', () => {
    calm.listeners.clear();
    const v = open(live());
    const moves = () => {
      v.press('Next page');
      const moving = pending() > 0;
      v.wait();
      return moving;
    };
    expect(moves()).toBe(true);
    act(() => calm.listeners.forEach((tell) => tell(true)));
    expect(moves()).toBe(false);
    v.update({ motion: 'full' });
    expect(moves()).toBe(true);
    act(() => v.tree.unmount());
    expect(calm.listeners.size).toBe(0);
  });
  it('reads the setting again when the viewer opens', async () => {
    calm.now = true; // Reanimated still says no
    const v = open(live());
    await act(async () => {});
    v.press('Next page');
    calm.now = false;
    expect([pending(), v.ref.current!.pageIndex]).toEqual([0, 1]);
  });
  it('gives the language of the book to its pages and its hotspots', () => {
    const v = open({ book: { ...book, lang: 'es' } });
    const named = v.tree.root.findAll((n) => n.props.accessibilityLanguage === 'es' && typeof n.type === 'string');
    expect(named.slice(0, 3).map((n) => n.props.accessibilityLabel)).toEqual(['Drills 1', 'Go to page 9', 'Shop']);
  });
  it('rejects bad options', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => open({ pageCount: 1.5 })).toThrow(RangeError);
    expect(() => open({ pageCount: 2, pageAspectRatio: 0 })).toThrow(RangeError);
    expect(() => open({ book: { ...book, format: 2 as 1 } })).toThrow('newer version');
    quiet.mockRestore();
  });
});
