import type { FlipBookProps } from '@foliflip/react-native';
import Native from '../spec/NativeFoliflipPdf.ts';
import { PdfError, type PdfErrorReason } from './error.ts';
import { PdfPage, SharpPage } from './page.tsx';

export { PdfError, type PdfErrorReason } from './error.ts';

export interface OpenPdfOptions {
  /** When it is missing or wrong, openPdf fails with the reason `password-needed` or `password-wrong`. */
  password?: string;
  /** The links of the file work: the ones to its pages, and http, https, mailto and tel. Default: true. */
  links?: boolean;
  /** Someone taps a link that leaves the book. It is for the app to open. Without this, those links are left out. */
  onLinkTap?: (event: PdfLinkTap) => void;
  /** Milliseconds without receiving anything of the file before it gives up. 0 or Infinity waits forever. Default: 30000. */
  timeout?: number;
  /** Stops opening the file. It fails with the reason of the signal, by default an AbortError. */
  signal?: AbortSignal;
  /** Bytes read so far of a file that comes from an address. The total is 0 when it is not known. */
  onProgress?: (loaded: number, total: number) => void;
}

export interface PdfLinkTap {
  /** Complete address of the link. */
  href: string;
  pageIndex: number;
}

export interface PdfFile {
  pageCount: number;
  /** Goes to FlipBook as it is, or with other props. */
  source: Required<Pick<FlipBookProps, 'pageCount' | 'pageAspectRatio' | 'renderPage' | 'renderZoom'>>;
  /** Frees the memory of the file. Call it when the viewer goes away, or when another file replaces this one. */
  close(): Promise<void>;
}

/** Opens a PDF from a path, or from a file://, content:// or http(s):// address. */
export async function openPdf(file: string, options: OpenPdfOptions = {}): Promise<PdfFile> {
  const { signal, timeout = 30000, links = true } = options;
  // Not a counter: after a reload it would begin again, with the old files still closing.
  const id = `${Date.now()}-${Math.random()}`;
  // The signals of React Native may have no reason of their own.
  const why = () => (signal as { reason?: unknown }).reason ?? Object.assign(new Error('foliflip: the file was not opened, because it was cancelled'), { name: 'AbortError' });
  if (signal?.aborted) throw why();

  const progress = Native.onProgress((event) => {
    if (event.id !== id || signal?.aborted) return;
    try {
      options.onProgress?.(event.loaded, event.total);
    } catch (error) {
      console.error(error); // it is of the app, and the file still opens
    }
  });
  let stop!: () => void;
  // Without waiting for the phone, that may take a while to notice.
  const stopped = new Promise<never>((_, fail) => {
    stop = () => {
      void Native.close(id);
      fail(why());
    };
  });
  signal?.addEventListener('abort', stop);
  try {
    // A longer time than the phone can count is forever.
    const opening = Native.open(id, file, options.password ?? null, timeout < 2 ** 31 ? timeout : 0);
    const { pageCount, width, height } = await Promise.race([opening, stopped]);
    const sheet = width / height;
    return {
      pageCount,
      source: {
        pageCount,
        pageAspectRatio: sheet,
        // With the file as key, the pages of another one do not begin with what this one left.
        renderPage: (index, context) => <PdfPage key={id} file={id} index={index} pageCount={pageCount} sheet={sheet} context={context} links={links} onLinkTap={options.onLinkTap} />,
        renderZoom: (index, { onError }) => <SharpPage key={id} file={id} index={index} onError={onError} />,
      },
      close: () => Native.close(id),
    };
  } catch (error) {
    if (signal?.aborted) throw why();
    // The phone says "server 404".
    const { code = 'unknown' } = error as { code?: string };
    const [reason, status] = code.split(' ');
    throw new PdfError(reasons.has(reason!) ? (reason as PdfErrorReason) : 'unknown', error, Number(status));
  } finally {
    progress.remove();
    signal?.removeEventListener('abort', stop);
  }
}

const reasons = new Set<string>(['password-needed', 'password-wrong', 'invalid-file', 'server', 'connection', 'old-system'] satisfies PdfErrorReason[]);
