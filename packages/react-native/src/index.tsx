import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type Ref } from 'react';
import { I18nManager, StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedProps, useAnimatedStyle, useReducedMotion } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';
import { parseBook, resolveUrl, type Hotspot } from '@foliflip/fold/book';
import { BookPageView } from './book-page.tsx';
import { Controls } from './controls.tsx';
import { jumpOf } from './images.ts';
import { canGo, clampPage, mountedPages, pageSize, pagesOf, shiftOf, spreadOf, type Layout } from './layout.ts';
import { Flap, Sheet } from './sheet.tsx';
import { useTurn, type TurnEvents } from './turn.ts';
import type { FlipBookController, FlipBookProps, Labels } from './types.ts';

export { BookError, parseBook } from '@foliflip/fold/book';
export type { Book, BookImage, BookPage, Hotspot } from '@foliflip/fold/book';
export type {
  FlipBookController, FlipBookError, FlipBookProps, HotspotTap, Labels, PageChange, PageImage, TurnEnd, TurnOptions, TurnStart,
} from './types.ts';

const LABELS: Labels = {
  book: 'Book',
  previous: 'Previous page',
  next: 'Next page',
  pages: (n, total) => (n.length > 1 ? `Pages ${n[0]} and ${n[1]} of ${total}` : `Page ${n[0] ?? 0} of ${total}`),
};

/** Page-flip viewer. Needs a GestureHandlerRootView above it, and a height. */
export function FlipBook({ ref, ...props }: FlipBookProps & { ref?: Ref<FlipBookController> }) {
  const { baseUrl, spread = 'auto', renderPage, renderImage, tapToTurn = false } = props;
  const book = useMemo(() => props.book && parseBook(props.book), [props.book]);
  // Without a book or a number of pages, it may still be loading.
  const count = book ? book.pages.length : (props.pageCount ?? 0);
  const ratio = book ? book.pages[0]!.width / book.pages[0]!.height : (props.pageAspectRatio ?? 0.7071);
  if (!Number.isInteger(count) || count < 0) throw new RangeError('foliflip: pageCount must be a whole number, 0 or more');
  if (!(ratio > 0 && ratio < Infinity)) throw new RangeError('foliflip: pageAspectRatio must be a positive number');
  const side = (props.direction ?? book?.direction) === 'rtl' ? -1 : 1;
  const lead = (props.cover ?? book?.cover) === false ? 0 : 1;

  const [box, setBox] = useState({ width: 0, height: 0 });
  const layout = useMemo<Layout>(
    () => ({ ...pageSize(box.width, box.height, ratio, spread), side, lead, count }),
    [box.width, box.height, ratio, spread, side, lead, count],
  );
  const [asked, setAsked] = useState(props.initialPageIndex ?? 0);
  const index = count ? clampPage(asked, count) : asked;
  /** The page asked for: it has to be mounted before the sheet that leads to it lifts. */
  const [ahead, setAhead] = useState<{ page: number; animate: boolean } | null>(null);
  /** Turns asked for before that one leaves, to keep the order. Null when none is about to leave. */
  const waiting = useRef<(() => void)[] | null>(null);

  /** What the events and the methods read, always up to date. */
  const now = useRef({ props, layout, index });
  const reported = useRef(`${index},`);
  const pages = useRef<ComponentRef<typeof View>>(null);
  const grabbed = useRef(0);

  /** Tells the app when the page changes, but not about the first one. */
  const report = () => {
    const { props, layout, index } = now.current;
    if (!layout.W || !layout.count) return;
    const visiblePages = pagesOf(layout, spreadOf(layout, index));
    const key = [index, ...visiblePages].join();
    if (key === reported.current) return;
    const initial = reported.current === `${index},`;
    reported.current = key;
    if (!initial) props.onPageChange?.({ pageIndex: index, visiblePages });
  };
  const [events] = useState<TurnEvents>(() => {
    const arrive = (index: number, to: number) => {
      now.current.index = index;
      setAsked(index);
      // One that has not left yet stays, even if it goes to the same page.
      if (!waiting.current) setAhead((it) => (it?.page === to ? null : it));
    };
    return {
      start: (from, to) => now.current.props.onTurnStart?.({ from, to }),
      land(index, completed, to) {
        arrive(index, to);
        now.current.props.onTurnEnd?.({ pageIndex: index, completed });
        report();
      },
      move(index) {
        arrive(index, index);
        report();
      },
    };
  });

  const system = useReducedMotion();
  const reduced = props.motion === 'reduced' || (props.motion !== 'full' && system);
  const turn = useTurn(layout, index, props.drag !== false, reduced, events);
  const { actions } = turn;

  useLayoutEffect(() => {
    now.current = { props, layout, index };
  });
  useLayoutEffect(() => {
    scheduleOnUI(actions.relayout, layout, now.current.index);
    report();
  }, [actions, layout]);
  useLayoutEffect(() => {
    if (!ahead) return;
    scheduleOnUI(actions.goTo, ahead.page, ahead.animate);
    const calls = waiting.current;
    waiting.current = null;
    calls?.forEach((call) => call());
  }, [actions, ahead]);

  const advance = (step: 1 | -1, animate = true) => {
    const call = () => scheduleOnUI(actions.advance, step, animate);
    if (waiting.current) waiting.current.push(call);
    else call();
  };
  const goTo = (target: number, animate = true) => {
    const { layout } = now.current;
    if (Number.isNaN(target)) return;
    if (!layout.count) {
      now.current.index = target;
      setAsked(target);
      return;
    }
    waiting.current = [];
    setAhead({ page: clampPage(target, layout.count), animate });
  };
  useImperativeHandle(ref, (): FlipBookController => ({
    get pageIndex() {
      return now.current.index;
    },
    next: (o) => advance(1, o?.animate),
    prev: (o) => advance(-1, o?.animate),
    goTo: (page, o) => goTo(page, o?.animate),
  }), [actions]);

  const failed = (error: unknown, pageIndex: number) => {
    if (props.onError) props.onError({ error, pageIndex });
    else console.error('foliflip: could not render page', pageIndex, error);
  };
  const tapHotspot = (hotspot: Hotspot, pageIndex: number) => {
    // Screen readers can press what does not take touches.
    if (turn.turning.value) return;
    const jump = jumpOf(hotspot.href);
    props.onHotspotTap?.({ hotspot, pageIndex, href: hotspot.href && jump === null ? resolveUrl(hotspot.href, baseUrl) : null });
    if (jump !== null) goTo(book!.pages.findIndex((page) => page.id === jump));
  };

  const measure = ({ nativeEvent: { layout: { width, height } } }: LayoutChangeEvent) => {
    // Hidden or without room, it stays as it was: the pages would lose their state.
    if (pageSize(width, height, ratio, spread).W) setBox({ width, height });
  };

  const pos = spreadOf(layout, index);
  const visible = count ? pagesOf(layout, pos) : [];
  const tap = ({ nativeEvent: { pageX } }: GestureResponderEvent) => {
    if (Math.abs(pageX - grabbed.current) > 8) return;
    pages.current?.measure((_x, _y, width, _height, left) => advance((pageX > left + width / 2 + shiftOf(layout, pos) ? side : -side) as 1 | -1));
  };

  // What the pages hold answers only while the sheet lies still.
  const still = useAnimatedProps(() => ({ pointerEvents: turn.turning.value ? ('none' as const) : ('box-none' as const) }));
  const moved = useAnimatedStyle(() => ({ opacity: turn.opacity.value, transform: [{ translateX: turn.shift.value }] }));

  const text = { ...LABELS, ...(book && { book: book.title }), ...props.labels };
  return (
    <View style={[styles.root, props.style]}>
      <View style={styles.stage} onLayout={measure}>
        {layout.W > 0 && count > 0 && (
          <GestureDetector gesture={turn.gesture}>
            <View
              ref={pages}
              collapsable={false}
              style={{ width: layout.W * (layout.double ? 2 : 1), height: layout.H }}
              // The buttons of a page are asked first, so a tap on them does not turn it.
              onStartShouldSetResponder={() => tapToTurn}
              onResponderGrant={(e) => void (grabbed.current = e.nativeEvent.pageX)}
              onResponderRelease={tap}>
              <Animated.View animatedProps={still} style={[StyleSheet.absoluteFill, moved]}>
                {mountedPages(layout, pos, ahead && spreadOf(layout, ahead.page)).map((i) => (
                  <Sheet key={i} index={i} layout={layout} turn={turn} current={visible.includes(i)}>
                    {book
                      ? <BookPageView book={book} index={i} W={layout.W} base={baseUrl} renderImage={renderImage} onHotspot={tapHotspot} onError={failed} />
                      : <View style={styles.content}>{renderPage?.(i)}</View>}
                  </Sheet>
                ))}
                <Flap layout={layout} turn={turn} />
              </Animated.View>
            </View>
          </GestureDetector>
        )}
      </View>
      {props.controls !== false && count > 0 && (
        <Controls
          name={text.book}
          previous={text.previous}
          next={text.next}
          status={text.pages(visible.map((i) => i + 1), count)}
          rtl={side < 0}
          canPrev={canGo(layout, pos, -1)}
          canNext={canGo(layout, pos, 1)}
          advance={advance}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { overflow: 'hidden' },
  // The book is laid out from left to right in every language, but not what the app draws in its pages.
  stage: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', direction: 'ltr' },
  content: { width: '100%', height: '100%', direction: I18nManager.getConstants().isRTL ? 'rtl' : 'ltr' },
});
