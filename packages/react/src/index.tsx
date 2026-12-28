'use client';

import {
  forwardRef, Suspense, useEffect, useImperativeHandle, useLayoutEffect, useReducer, useRef, useState, useSyncExternalStore,
  type CSSProperties, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  createFlipBook, parseBook, resolveUrl, type Book, type FlipBookBaseOptions, type FlipBookController as Viewer, type RenderContext,
} from 'foliflip';

export { BookError, parseBook } from 'foliflip';

export type {
  Book, BookImage, BookPage, FlipBookError, FlipBookPlugin, Hotspot, HotspotTap, Labels, PageChange, PageContext, RenderContext, TurnEnd, TurnOptions, TurnStart,
} from 'foliflip';

/** What a ref to the component gives. Calls made before the viewer is ready are answered when it opens, and until then there are no visible pages. */
export type FlipBookController = Omit<Viewer, 'update' | 'destroy'>;

/** Pages drawn by something other than React, such as a PDF. */
export type PageSource = Required<Pick<FlipBookBaseOptions, 'pageCount' | 'renderPage'>> & Pick<FlipBookBaseOptions, 'pageAspectRatio' | 'renderZoom'>;

export interface FlipBookProps extends Omit<FlipBookBaseOptions, 'book' | 'renderPage' | 'renderZoom'> {
  /** The parsed JSON of a book, or undefined while it loads. Use this, or pageCount and renderPage. A bad book throws a BookError. */
  book?: Book | undefined;
  /** What `openPdf` gives as `source`. It takes the place of pageCount, pageAspectRatio and renderPage. */
  source?: PageSource;
  /** Content of a page. Pages far from the open one are unmounted and lose their state. `goTo` is for the links to other pages. */
  renderPage?: (pageIndex: number, context: Pick<RenderContext, 'goTo'>) => ReactNode;
  className?: string;
  /** The box needs a height, here or in your stylesheet. */
  style?: CSSProperties;
}

const VALUES = ['book', 'baseUrl', 'pageCount', 'pageAspectRatio', 'spread', 'direction', 'cover', 'drag', 'cornerHint', 'tapToTurn', 'motion', 'controls', 'labels'] as const;

const useBrowserEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;
const never = () => () => {};
const yes = () => true;
const no = () => false;

/** The book may still be loading: meanwhile the box is empty. */
const isReady = (props: FlipBookProps) => !!props.book || !!props.source || props.pageCount !== undefined;

/** Creates the viewer. It goes before the pages so that their own effects already find them in the document. */
function Start({ create }: { create: (container: HTMLElement) => () => void }) {
  const mark = useRef<HTMLElement>(null);
  useBrowserEffect(() => create(mark.current!.parentElement!), []);
  return <i ref={mark} hidden />;
}

export const FlipBook = forwardRef<FlipBookController, FlipBookProps>(function FlipBook(given, ref) {
  const { source } = given;
  const props = source ? { ...given, pageCount: source.pageCount, pageAspectRatio: source.pageAspectRatio } : given;
  const { className, style, renderPage } = props;
  const viewer = useRef<Viewer | null>(null);
  const latest = useRef(props);
  const sent = useRef(props);
  const lastPage = useRef<number>(undefined);
  /** Calls made while there is no viewer. */
  const waiting = useRef<((viewer: Viewer) => void)[]>([]);
  /** One element per mounted page, filled through a portal. They are ours, so they outlive a viewer. */
  const slots = useRef(new Map<number, HTMLElement>());
  const closing = useRef(false);
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  // False on the server and while hydrating, so both write the same HTML.
  const live = useSyncExternalStore(never, yes, no);

  useBrowserEffect(() => {
    latest.current = props;
  });

  /** Gives React an element to fill. */
  const fill = useRef<NonNullable<FlipBookBaseOptions['renderPage']>>((i, element, { signal }) => {
    let slot = slots.current.get(i);
    if (!slot) {
      slot = element.ownerDocument.createElement('div');
      slot.style.display = 'contents';
      slots.current.set(i, slot);
      refresh();
    }
    element.append(slot);
    signal.addEventListener('abort', () => {
      // When React hides the book, its pages wait here with their state.
      if (closing.current || slot.parentNode !== element) return;
      slots.current.delete(i);
      refresh();
    });
  });
  const pagesOf = ({ source }: FlipBookProps) => ({ renderPage: source?.renderPage ?? fill.current, renderZoom: source?.renderZoom });

  function create(container: HTMLElement) {
    // Hidden by React and shown again, the book comes back as it was; the effect below brings it up to date.
    const now = isReady(latest.current) ? latest.current : props;
    const options: FlipBookBaseOptions = { initialPageIndex: lastPage.current ?? now.initialPageIndex, plugins: now.plugins };
    for (const key of VALUES) (options as Record<string, unknown>)[key] = now[key];
    const book = createFlipBook(container, {
      ...options,
      // Without them there is a book: isReady() saw it.
      pageCount: now.pageCount!,
      ...pagesOf(now),
      onPageChange: (e) => latest.current.onPageChange?.(e),
      onHotspotTap: (e) => latest.current.onHotspotTap?.(e),
      onTurnStart: (e) => latest.current.onTurnStart?.(e),
      onTurnEnd: (e) => latest.current.onTurnEnd?.(e),
      onError(e) {
        if (latest.current.onError) latest.current.onError(e);
        else console.error('foliflip: could not render page', e.pageIndex, e.error);
      },
    });
    viewer.current = book;
    sent.current = now;
    for (const [i, slot] of slots.current)
      if (!container.contains(slot)) {
        slots.current.delete(i);
        refresh();
      }
    for (const call of waiting.current.splice(0)) call(book);
    return () => {
      // React runs the effects again when it shows the book after hiding it.
      const open = (lastPage.current = book.pageIndex);
      viewer.current = null;
      closing.current = true;
      book.destroy();
      closing.current = false;
      // It was going to another page: it arrives when the book comes back.
      const target = book.pageIndex;
      if (target !== open) waiting.current.push((v) => v.goTo(target, { animate: false }));
    };
  }

  useBrowserEffect(() => {
    const patch: Record<string, unknown> = {};
    for (const key of VALUES) if (props[key] !== sent.current[key]) patch[key] = props[key];
    if (source !== sent.current.source) Object.assign(patch, pagesOf(props));
    sent.current = props;
    if (Object.keys(patch).length) viewer.current?.update(patch);
  });

  const [api] = useState(() => {
    const call = (go: (v: Viewer) => void, later: (v: Viewer) => void) => (viewer.current ? go(viewer.current) : void waiting.current.push(later));
    const still = { animate: false };
    const controller: FlipBookController = {
      get pageIndex() {
        return viewer.current?.pageIndex ?? lastPage.current ?? latest.current.initialPageIndex ?? 0;
      },
      get visiblePages() {
        return viewer.current?.visiblePages ?? [];
      },
      next: (o) => call((v) => v.next(o), (v) => v.next(still)),
      prev: (o) => call((v) => v.prev(o), (v) => v.prev(still)),
      goTo: (i, o) => call((v) => v.goTo(i, o), (v) => v.goTo(i, still)),
    };
    return { controller, context: { goTo: controller.goTo } };
  });
  useImperativeHandle(ref, () => api.controller, []);

  return (
    <div className={className} style={style}>
      {live && isReady(props) && <Start key="start" create={create} />}
      {live
        ? !props.book && !source && [...slots.current].filter(([i]) => i < (props.pageCount ?? 0)).map(([i, element]) => createPortal(<Suspense fallback={null}>{renderPage?.(i, api.context)}</Suspense>, element, String(i)))
        : <Pages {...props} context={api.context} />}
    </div>
  );
});

/** All the pages in order, for search engines and for browsers without JavaScript. */
function Pages({ book: raw, baseUrl, renderPage, pageCount = 0, pageAspectRatio = 0.7071, context }: FlipBookProps & { context: Pick<RenderContext, 'goTo'> }) {
  const book: Book | undefined = raw && parseBook(raw);
  const page = (i: number, ratio: number, content: ReactNode) => (
    <div key={i} style={{ position: 'relative', width: `min(100%, ${ratio * 100}cqh)`, aspectRatio: ratio, margin: '0 auto 16px', containerType: 'size' } as CSSProperties}>
      {content}
    </div>
  );
  return (
    <div lang={book?.lang} style={{ height: '100%', overflow: 'auto', containerType: 'size' } as CSSProperties}>
      {book
        ? book.pages.map((p, i) => {
            const images = (p.images ?? []).filter((image) => image.use !== 'zoom').sort((a, b) => a.width - b.width);
            const url = (src: string) => resolveUrl(src, baseUrl);
            // The second size is the one phones use.
            const main = images[1] ?? images[0];
            return page(i, p.width / p.height, (
              <>
                {main && <img src={url(main.src)} alt={p.alt} width={p.width} height={p.height} loading={i ? 'lazy' : undefined} style={{ width: '100%', height: '100%' }} />}
                {p.text && <p style={{ position: 'absolute', width: 1, height: 1, margin: 0, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }}>{p.text}</p>}
                {p.hotspots?.map(({ id, href, label, x, y, w, h }) => href && href[0] !== '#' && (
                  <a key={id} href={url(href)} aria-label={label} style={{ position: 'absolute', left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }} />
                ))}
              </>
            ));
          })
        : Array.from({ length: pageCount }, (_, i) => page(i, pageAspectRatio, <Suspense fallback={null}>{renderPage?.(i, context)}</Suspense>))}
    </div>
  );
}
