import type { ReactElement, ReactNode } from 'react';
import type { ImageStyle, StyleProp, ViewStyle } from 'react-native';
import type { Book, Hotspot } from '@foliflip/fold/book';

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
  /** Complete address of the link, for the app to open. Null when it only has data, or goes to a page of the book. */
  href: string | null;
}

export interface Labels {
  /** Name of the book for screen readers. Default: its title. */
  book: string;
  previous: string;
  next: string;
  zoomIn: string;
  zoomOut: string;
  /** Button over a page whose image did not arrive. */
  retry: string;
  /** Page numbers start at 1. Gets one number, or two when a pair is visible. */
  pages: (numbers: number[], total: number) => string;
}

/** What `renderImage` has to pass to the image component. */
export interface PageImage {
  source: { uri: string };
  style: ImageStyle;
  /** Takes away the page number that shows while the image arrives. */
  onLoad: () => void;
  /** Shows the button to try again. */
  onError: () => void;
}

export interface TurnOptions {
  animate?: boolean;
}

/** What a ref to the component gives. */
export interface FlipBookController {
  /** Last page asked for, from 0. */
  readonly pageIndex: number;
  /** One index, or two in a pair. */
  readonly visiblePages: number[];
  next(options?: TurnOptions): void;
  prev(options?: TurnOptions): void;
  goTo(pageIndex: number, options?: TurnOptions): void;
}

/** What `renderPage` and `renderZoom` get to draw a page. */
export interface PageContext {
  /** Turns to another page, for the links of this one. */
  goTo: FlipBookController['goTo'];
  /** Whether the reader sees the page. The others are its neighbours. */
  open: boolean;
  /** Tells `onError` that something of this page failed. */
  onError: (error: unknown) => void;
  /** What a page shows until its picture arrives: its number. With a function, also the button to try again, that calls it. */
  placeholder: (again?: () => void) => ReactElement;
}

export interface FlipBookProps {
  /** The parsed JSON of a book. Use this, or pageCount and renderPage. A bad book throws a BookError. */
  book?: Book;
  /** Address of that JSON: its images and links are relative to it. */
  baseUrl?: string;
  pageCount?: number;
  /** Content of a page. Pages far from the open one are unmounted and lose their state. `goTo` is for the links to other pages. */
  renderPage?: (pageIndex: number, context: PageContext) => ReactNode;
  /** Sharper version of a page, shown over it while it is enlarged above 1.5 times. It does not take touches. */
  renderZoom?: (pageIndex: number, context: PageContext) => ReactNode;
  /** Width divided by height. Default: 0.7071, an A4 sheet. A book uses the one of its first page. */
  pageAspectRatio?: number;
  /** Starts at 0. Only read when the viewer is created. */
  initialPageIndex?: number;
  /** Default: "auto", two pages from about 725 points wide when they fit, or one while a screen reader is on. */
  spread?: 'auto' | 'single' | 'double';
  /** Reading direction. Default: the one of the book, or "ltr". */
  direction?: 'ltr' | 'rtl';
  /** The first page stands alone, as the cover of a book. Default: what the book says, or true. */
  cover?: boolean;
  /** Default: true. */
  drag?: boolean;
  /** Pinch, double tap and two buttons, up to 4 times. Default: true. */
  zoom?: boolean;
  /** Turns the page with a tap on it. With it, a double tap does not zoom. Default: false, because pages can have buttons. */
  tapToTurn?: boolean;
  /** Default: "auto", which follows the setting of the phone. */
  motion?: 'auto' | 'full' | 'reduced';
  /** Previous and next buttons, and the ones of the zoom. Default: true. */
  controls?: boolean;
  labels?: Partial<Labels>;
  /** Draws the images of a book with another component, such as the one of expo-image. */
  renderImage?: (image: PageImage) => ReactElement;
  /** The box needs a height. */
  style?: StyleProp<ViewStyle>;
  onPageChange?: (event: PageChange) => void;
  onHotspotTap?: (event: HotspotTap) => void;
  onTurnStart?: (event: TurnStart) => void;
  onTurnEnd?: (event: TurnEnd) => void;
  onError?: (event: FlipBookError) => void;
}
