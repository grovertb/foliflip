import type { Book, BookPage, Hotspot } from '@foliflip/fold/book';

export type { Book, BookImage, BookPage, Hotspot } from '@foliflip/fold/book';

export interface PageContext {
  /** Aborted when the page is unmounted: stop downloads and remove listeners. */
  signal: AbortSignal;
}

export interface RenderContext extends PageContext {
  /** Turns to another page, for the links inside this one. */
  goTo(pageIndex: number, options?: TurnOptions): void;
}

export interface PageChange {
  /** The last page asked for or, after a gesture or a button, the first visible one. */
  pageIndex: number;
  visiblePages: number[];
}

export interface TurnStart {
  /** First visible page before the turn, and the page it leads to. */
  from: number;
  to: number;
}

export interface TurnEnd {
  pageIndex: number;
  /** False when the sheet went back. */
  completed: boolean;
}

export interface FlipBookError {
  error: unknown;
  pageIndex: number;
}

export interface HotspotTap {
  hotspot: Hotspot;
  pageIndex: number;
  /** Complete address of the link. Null when it only has data, or goes to a page of the book. */
  href: string | null;
  /** Stops the viewer from opening the link. */
  preventDefault(): void;
}

/**
 * What a plugin gets for every page of a book.
 * @experimental Only for the plugins of this package. It can change in any version.
 */
export interface PluginPage extends PageContext {
  page: BookPage;
  pageIndex: number;
  /** Covers exactly the image of the page. */
  element: HTMLElement;
  /** Completes a path relative to the book. */
  resolve(url: string): string;
  goToId(pageId: string): void;
  tap(event: HotspotTap): void;
}

/**
 * What a plugin gets for the whole viewer.
 * @experimental Only for the plugins of this package. It can change in any version.
 */
export interface PluginHost {
  root: HTMLElement;
  stage: HTMLElement;
  book: HTMLElement;
  /** Aborted when the viewer is destroyed. */
  signal: AbortSignal;
  options(): FlipBookOptions;
  /** Indexes of the visible pages. */
  visible(): number[];
  /** Element of a mounted page. */
  page(pageIndex: number): HTMLElement | undefined;
  /** Adds a button to the bar, with the outline of its icon in a 24 x 24 box. */
  button(path: string, onClick: () => void): HTMLButtonElement;
  /** Takes the sheet from the finger, and lowers the corner. */
  letGo(): void;
  /** The event comes from something interactive or, with `input`, that needs the drag or the keys for itself. */
  owns(event: Event, input?: boolean): boolean;
  /** Whether motion should be reduced. */
  reduced(): boolean;
  /** Completes a path relative to the book. */
  resolve(url: string): string;
  failed(error: unknown, pageIndex: number): void;
}

/** What `zoom()` and `hotspots()` return, for the option `plugins`. */
export interface FlipBookPlugin {
  name: string;
  /**
   * Runs once per viewer. What it returns is called when the pages change, turn or get another size.
   * @experimental
   */
  setup?(host: PluginHost): (turning: boolean) => void;
  /** @experimental */
  renderPage?(page: PluginPage): void;
}

export interface Labels {
  /** Accessible name of the viewer. Default: the title of the book. */
  book: string;
  previous: string;
  next: string;
  /** Page numbers start at 1. Gets one number, or two when a pair is visible. */
  pages: (numbers: number[], total: number) => string;
  /** Button of a page that could not be shown. Default: "Try again". */
  retry: string;
  /** Buttons of the zoom plugin. */
  zoomIn: string;
  zoomOut: string;
}

/** Every option, none of them required. */
export interface FlipBookBaseOptions {
  /** The parsed JSON of a book. Use this, or pageCount and renderPage. A bad book throws a BookError. */
  book?: Book;
  /** Address of that JSON: its images and links are relative to it. Default: the current page. Needed in pages without an address, such as HTML given to a WebView. */
  baseUrl?: string;
  /** Only read when the viewer is created. */
  plugins?: FlipBookPlugin[];
  pageCount?: number;
  /** Fills an element with the content of a page. */
  renderPage?: (pageIndex: number, element: HTMLElement, context: RenderContext) => void | Promise<void>;
  /** With the zoom plugin, draws a sharper version of an enlarged page over it. */
  renderZoom?: (pageIndex: number, element: HTMLElement, context: PageContext) => Promise<void>;
  /** Width divided by height. Default: 0.7071, an A4 sheet. A book uses the one of its first page. */
  pageAspectRatio?: number;
  /** Starts at 0. Only read when the viewer is created. */
  initialPageIndex?: number;
  /** Default: "auto", two pages from about 725 px wide when they fit. */
  spread?: 'auto' | 'single' | 'double';
  /** Reading direction. Default: the one of the book, or "ltr". */
  direction?: 'ltr' | 'rtl';
  /** The first page stands alone, as the cover of a book. Default: what the book says, or true. */
  cover?: boolean;
  /** Default: true. */
  drag?: boolean;
  /** Lifts the corner a little when the mouse gets close. Default: true. */
  cornerHint?: boolean;
  /** Turns the page with a tap on it. Default: false, because pages can have buttons. */
  tapToTurn?: boolean;
  /** Default: "auto", which follows prefers-reduced-motion. */
  motion?: 'auto' | 'full' | 'reduced';
  /** Previous and next buttons. Default: true. */
  controls?: boolean;
  labels?: Partial<Labels>;
  onPageChange?: (event: PageChange) => void;
  /** Needs the hotspots plugin. */
  onHotspotTap?: (event: HotspotTap) => void;
  onTurnStart?: (event: TurnStart) => void;
  onTurnEnd?: (event: TurnEnd) => void;
  onError?: (event: FlipBookError) => void;
}

/** What createFlipBook accepts: a `book`, or `pageCount` with `renderPage`. */
export type FlipBookOptions = FlipBookBaseOptions & ({ book: Book } | Required<Pick<FlipBookBaseOptions, 'pageCount' | 'renderPage'>>);

/** What update() accepts: all but what is only read at the start. */
export type UpdateOptions = Omit<FlipBookBaseOptions, 'plugins' | 'initialPageIndex'>;

export interface TurnOptions {
  animate?: boolean;
}

/** What createFlipBook returns. */
export interface FlipBookController {
  /** The last page asked for or, after a gesture or a button, the first visible one. From 0. */
  readonly pageIndex: number;
  /** One index, or two in a pair. */
  readonly visiblePages: number[];
  next(options?: TurnOptions): void;
  prev(options?: TurnOptions): void;
  goTo(pageIndex: number, options?: TurnOptions): void;
  /** Changes options and keeps the current page. */
  update(options: UpdateOptions): void;
  destroy(): void;
}
