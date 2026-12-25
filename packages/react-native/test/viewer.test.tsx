import { createRef } from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { FlipBook, type Book, type FlipBookController, type FlipBookProps } from '../src/index.tsx';
import { play } from './native.tsx';

beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});

const is = (node: ReactTestInstance, type: string) => String(node.type) === type;

const book: Book = {
  format: 1,
  title: 'Tools',
  pages: Array.from({ length: 12 }, (_, i) => ({
    id: `p${i + 1}`, width: 1000, height: 1400, alt: `Drills ${i + 1}`,
    images: [{ width: 320, src: `${i + 1}-320.webp` }, { width: 1080, src: `${i + 1}-1080.webp` }],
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
  act(() => void (tree = create(<FlipBook ref={ref} {...all} />)));
  const resize = (width: number) => act(() => tree.root.findAll((n) => is(n, 'View') && n.props.onLayout)[0]!.props.onLayout({ nativeEvent: { layout: { width, height: 700 } } }));
  resize(width);
  const by = (label: string) => tree.root.find((n) => is(n, 'Pressable') && n.props.accessibilityLabel === label);
  return {
    ref, log, tree, resize, by,
    press: (label: string) => act(() => by(label).props.onPress()),
    wait: () => act(() => play(1.2)),
    update: (more: FlipBookProps) => act(() => tree.update(<FlipBook ref={ref} {...all} {...more} />)),
    texts: () => tree.root.findAll((n) => is(n, 'Text')).map((n) => n.children.join('')),
  };
}
const live = (extra: FlipBookProps = {}): FlipBookProps => ({ pageCount: 300, renderPage: (i) => <b>{`#${i}`}</b>, ...extra });
const mounted = (tree: ReactTestRenderer) => tree.root.findAll((n) => is(n, 'b')).map((n) => Number(n.children[0]!.toString().slice(1)));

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
    const v = open(live({ initialPageIndex: 4 }));
    const page = () => v.tree.root.findAll((n) => is(n, 'b') && n.children[0] === '#4')[0]!.instance;
    const before = page();
    v.resize(1200);
    expect(v.texts()).toEqual(['Pages 4 and 5 of 300']);
    expect([v.ref.current!.pageIndex, page() === before]).toEqual([4, true]);
    expect(v.log).toEqual(['page 4 [3,4]']);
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
  it('rejects bad options', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => open({ pageCount: 1.5 })).toThrow(RangeError);
    expect(() => open({ pageCount: 2, pageAspectRatio: 0 })).toThrow(RangeError);
    expect(() => open({ book: { ...book, format: 2 } })).toThrow('newer version');
    quiet.mockRestore();
  });
});
