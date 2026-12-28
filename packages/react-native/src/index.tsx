import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type Ref } from 'react';
import { AccessibilityInfo, I18nManager, Platform, StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedProps, useAnimatedStyle, useReducedMotion } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';
import { parseBook, resolveUrl, type Hotspot } from '@foliflip/fold/book';
import { BookPageView } from './book-page.tsx';
import { Controls } from './controls.tsx';
import { jumpOf } from './images.ts';
import { canGo, clampPage, mountedPages, pageSize, pagesOf, shiftOf, spreadOf, type Layout } from './layout.ts';
import { isDouble, isTap, type Touch } from './lens.ts';
import { Flap, Sheet } from './sheet.tsx';
import { PageNumber, Retry } from './status.tsx';
import { useTurn, type TurnEvents } from './turn.ts';
import type { FlipBookController, FlipBookProps, Labels, PageContext, TurnOptions } from './types.ts';

export { BookError, parseBook, resolveUrl } from '@foliflip/fold/book';
export type { Book, BookImage, BookPage, Hotspot } from '@foliflip/fold/book';
export type {
  FlipBookController, FlipBookError, FlipBookProps, HotspotTap, Labels, PageChange, PageContext, PageImage, TurnEnd, TurnOptions, TurnStart,
} from './types.ts';

const LABELS: Labels = {
  book: 'Book',
  previous: 'Previous page',
  next: 'Next page',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  retry: 'Try again',
  pages: (n, total) => (n.length > 1 ? `Pages ${n[0]} and ${n[1]} of ${total}` : `Page ${n[0] ?? 0} of ${total}`),
};

/** Page-flip viewer. Needs a GestureHandlerRootView above it, and a height. */
export function FlipBook({ ref, ...props }: FlipBookProps & { ref?: Ref<FlipBookController> }) {
  const { baseUrl, renderPage, renderZoom, renderImage, tapToTurn = false, zoom = true } = props;
  const book = useMemo(() => props.book && parseBook(props.book), [props.book]);
  // Without a book or a number of pages, it may still be loading.
  const count = book ? book.pages.length : (props.pageCount ?? 0);
  const ratio = book ? book.pages[0]!.width / book.pages[0]!.height : (props.pageAspectRatio ?? 0.7071);
  if (!Number.isInteger(count) || count < 0) throw new RangeError('foliflip: pageCount must be a whole number, 0 or more');
  if (!(ratio > 0 && ratio < Infinity)) throw new RangeError('foliflip: pageAspectRatio must be a positive number');
  const side = (props.direction ?? book?.direction) === 'rtl' ? -1 : 1;
  const lead = (props.cover ?? book?.cover) === false ? 0 : 1;

  const [reader, setReader] = useState(false);
  // Two pages side by side are too small for some.
  const spread = reader && (props.spread ?? 'auto') === 'auto' ? 'single' : (props.spread ?? 'auto');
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
  /** The scale it goes to, and the page that needs its sharpest image. */
  const [scale, setScale] = useState(1);
  const [sharp, setSharp] = useState<number | null>(null);
  const enlarged = scale > 1;

  /** What the events and the methods read, always up to date. */
  const text = { ...LABELS, ...(book && { book: book.title }), ...props.labels };
  const now = useRef({ props, layout, index, text });
  const reported = useRef(`${index},`);
  const pages = useRef<ComponentRef<typeof View>>(null);
  const grabbed = useRef(0);
  const stage = useRef<ComponentRef<typeof View>>(null);
  const press = useRef<Touch | null>(null);
  const tapped = useRef<Touch | null>(null);
  /** The names of the mounted pages, for screen readers. */
  const names = useRef<Record<number, ComponentRef<typeof View> | null>>({});
  /** The page that a pressed link leads to, until it is open. */
  const heading = useRef<number | null>(null);
  /** The open page, if its name was read: its number is not announced too. */
  const told = useRef<number | null>(null);

  /** Tells the app when the page changes, but not about the first one. The live region of the page number is only for Android, and goes away with the controls. */
  const report = (asked = false) => {
    const { props, layout, index, text } = now.current;
    if (!layout.W || !layout.count) return;
    const visiblePages = pagesOf(layout, spreadOf(layout, index));
    const key = [index, ...visiblePages].join();
    if (key === reported.current) return;
    const initial = reported.current === `${index},`;
    reported.current = key;
    if (initial) return;
    if (asked && heading.current === null && (Platform.OS === 'ios' || props.controls === false)) AccessibilityInfo.announceForAccessibility(text.pages(visiblePages.map((i) => i + 1), layout.count));
    props.onPageChange?.({ pageIndex: index, visiblePages });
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
      land(index, completed, to, asked) {
        arrive(index, to);
        if (!completed) heading.current = null;
        now.current.props.onTurnEnd?.({ pageIndex: index, completed });
        report(asked);
      },
      move(index, asked) {
        arrive(index, index);
        report(asked);
      },
      aim: setScale,
      sharpen: setSharp,
    };
  });

  // Reanimated only knows how the setting was when the app started.
  const [system, setSystem] = useState(useReducedMotion());
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setSystem);
    AccessibilityInfo.isScreenReaderEnabled().then(setReader);
    const listeners = [
      AccessibilityInfo.addEventListener('reduceMotionChanged', setSystem),
      AccessibilityInfo.addEventListener('screenReaderChanged', setReader),
    ];
    return () => listeners.forEach((it) => it.remove());
  }, []);
  const reduced = props.motion === 'reduced' || (props.motion !== 'full' && system);
  const turn = useTurn(layout, index, { drag: props.drag !== false, reduced, zoom, enlarged }, events);
  const { actions } = turn;

  useLayoutEffect(() => {
    now.current = { props, layout, index, text };
  });
  useLayoutEffect(() => {
    scheduleOnUI(actions.relayout, layout, box, now.current.index);
    report();
  }, [actions, layout]);
  useLayoutEffect(() => {
    if (!zoom) scheduleOnUI(actions.unzoom, true);
  }, [actions, zoom]);
  useLayoutEffect(() => {
    if (!ahead) return;
    scheduleOnUI(actions.goTo, ahead.page, ahead.animate);
    const calls = waiting.current;
    waiting.current = null;
    calls?.forEach((call) => call());
  }, [actions, ahead]);

  /** A screen reader loses its place when what it pressed goes away, so it goes to the name of a page, and reads it. */
  const read = (i: number) => {
    const name = names.current[i];
    if (name) AccessibilityInfo.sendAccessibilityEvent(name, 'focus');
  };
  const advance = (step: 1 | -1, animate = true) => {
    heading.current = null;
    const call = () => scheduleOnUI(actions.advance, step, animate);
    if (waiting.current) waiting.current.push(call);
    else call();
  };
  const goTo = (target: number, { animate = true }: TurnOptions = {}) => {
    const { layout } = now.current;
    if (Number.isNaN(target)) return;
    heading.current = null;
    if (!layout.count) {
      now.current.index = target;
      setAsked(target);
      return;
    }
    waiting.current = [];
    setAhead({ page: clampPage(target, layout.count), animate });
  };
  /** What a link of a page does. */
  const leave = (i: number, target: number, options?: TurnOptions) => {
    goTo(target, options);
    const to = clampPage(target, now.current.layout.count);
    if (to !== i && !Number.isNaN(target)) heading.current = to;
  };
  useImperativeHandle(ref, (): FlipBookController => ({
    get pageIndex() {
      return now.current.index;
    },
    get visiblePages() {
      const { layout, index } = now.current;
      return pagesOf(layout, spreadOf(layout, index));
    },
    next: (o) => advance(1, o?.animate),
    prev: (o) => advance(-1, o?.animate),
    goTo,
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
    if (jump !== null) leave(pageIndex, book!.pages.findIndex((page) => page.id === jump));
  };

  const measure = ({ nativeEvent: { layout: { width, height } } }: LayoutChangeEvent) => {
    // Hidden or without room, it stays as it was: the pages would lose their state.
    if (pageSize(width, height, ratio, spread).W) setBox({ width, height });
  };

  const pos = spreadOf(layout, index);
  const visible = count ? pagesOf(layout, pos) : [];
  // Not in a layout effect: the phone still has the new page hidden, and would do nothing.
  useEffect(() => {
    if (told.current !== index) told.current = null;
    const to = heading.current;
    if (to === null || !visible.includes(to)) return;
    heading.current = null;
    told.current = index;
    read(to);
  });
  const contextOf = (i: number): PageContext => ({
    goTo: (target, options) => leave(i, target, options),
    open: visible.includes(i),
    onError: (error) => failed(error, i),
    placeholder: (again) => <><PageNumber index={i} />{again && <Retry text={text.retry} onPress={() => { read(i); again(); }} />}</>,
  });
  const tap = ({ nativeEvent: { pageX } }: GestureResponderEvent) => {
    if (Math.abs(pageX - grabbed.current) > 8) return;
    pages.current?.measure((_x, _y, width, _height, left) => advance((pageX > left + width / 2 + shiftOf(layout, pos) ? side : -side) as 1 | -1));
  };

  const touchAt = ({ nativeEvent: { pageX: x, pageY: y, timestamp: time } }: GestureResponderEvent): Touch => ({ x, y, time: Number(time) });
  /** A tap that no button of a page took. */
  const tapPaper = (e: GestureResponderEvent) => {
    const at = touchAt(e);
    const last = tapped.current;
    tapped.current = press.current && isTap(press.current, at) ? at : null;
    if (!last || !tapped.current || !isDouble(last, at)) return;
    tapped.current = null;
    stage.current?.measure((_x, _y, _width, _height, left, top) => scheduleOnUI(actions.zoomAt, at.x - left, at.y - top));
  };

  // What the pages hold answers only while the sheet lies still.
  const still = useAnimatedProps(() => ({ pointerEvents: turn.turning.value ? ('none' as const) : ('box-none' as const) }));
  const lens = useAnimatedStyle(() => {
    const [scale, translateX, translateY] = turn.lens.value;
    return { transform: [{ translateX }, { translateY }, { scale }] };
  });
  const moved = useAnimatedStyle(() => ({ opacity: turn.opacity.value, transform: [{ translateX: turn.shift.value }] }));

  return (
    <View style={[styles.root, props.style]}>
      <GestureDetector gesture={turn.gestures.zoom}>
        <View
          ref={stage}
          collapsable={false}
          style={styles.stage}
          onLayout={measure}
          // After the buttons of the pages, that never wait for a second tap.
          onStartShouldSetResponder={() => zoom && !tapToTurn}
          onResponderGrant={(e) => void (press.current = touchAt(e))}
          onResponderRelease={tapPaper}>
          <Animated.View style={[styles.lens, lens]}>
            {layout.W > 0 && count > 0 && (
              <GestureDetector gesture={turn.gestures.turn}>
                <View
                  ref={pages}
                  collapsable={false}
                  style={{ width: layout.W * (layout.double ? 2 : 1), height: layout.H }}
                  // The buttons of a page are asked first, so a tap on them does not turn it.
                  onStartShouldSetResponder={() => tapToTurn && !enlarged}
                  onResponderGrant={(e) => void (grabbed.current = e.nativeEvent.pageX)}
                  onResponderRelease={tap}>
                  <Animated.View animatedProps={still} style={[StyleSheet.absoluteFill, moved]}>
                    {mountedPages(layout, pos, ahead && spreadOf(layout, ahead.page)).map((i) => (
                      <Sheet key={i} index={i} layout={layout} turn={turn} current={visible.includes(i)} name={text.pages([i + 1], count)} named={(view) => void (names.current[i] = view)}>
                        {book
                          ? <BookPageView book={book} index={i} W={layout.W} base={baseUrl} open={visible.includes(i)} sharp={sharp === i} retry={text.retry} renderImage={renderImage} onHotspot={tapHotspot} onAgain={() => read(i)} onError={failed} />
                          : <View style={styles.content}>{renderPage?.(i, contextOf(i))}</View>}
                        {!book && renderZoom && sharp === i && (
                          <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, styles.content]}>
                            {renderZoom(i, contextOf(i))}
                          </View>
                        )}
                      </Sheet>
                    ))}
                    <Flap layout={layout} turn={turn} />
                  </Animated.View>
                </View>
              </GestureDetector>
            )}
          </Animated.View>
        </View>
      </GestureDetector>
      {props.controls !== false && count > 0 && (
        <Controls
          name={text.book}
          previous={text.previous}
          next={text.next}
          status={text.pages(visible.map((i) => i + 1), count)}
          // The name of the page is read instead.
          quiet={heading.current !== null || told.current === index}
          rtl={side < 0}
          canPrev={canGo(layout, pos, -1)}
          canNext={canGo(layout, pos, 1)}
          advance={advance}
          zoom={zoom ? { in: text.zoomIn, out: text.zoomOut, scale, step: (way) => scheduleOnUI(actions.zoomStep, way) } : null}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { overflow: 'hidden' },
  // The book is laid out from left to right in every language, but not what the app draws in its pages.
  stage: { flex: 1, minHeight: 0, overflow: 'hidden', direction: 'ltr' },
  lens: { flex: 1, alignItems: 'center', justifyContent: 'center', transformOrigin: [0, 0, 0] },
  content: { width: '100%', height: '100%', direction: I18nManager.getConstants().isRTL ? 'rtl' : 'ltr' },
});
