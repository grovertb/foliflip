import { resolveUrl, type Book, type BookPage } from '@foliflip/fold/book';
import type { FlipBookPlugin, HotspotTap, PageContext } from './types.ts';

interface Host {
  plugins: FlipBookPlugin[];
  /** Calls back with the width of the sheet, now and when it changes. */
  onWidth: (callback: (width: number) => void, signal: AbortSignal) => void;
  goToId: (pageId: string) => void;
  tap: (event: HotspotTap) => void;
  /** For problems after the page was ready. */
  onError: (error: unknown, pageIndex: number) => void;
}

/** Returns the renderPage of a book made of images. */
export function bookPages(book: Book, base: string, host: Host) {
  const ratio = (p: BookPage) => p.width / p.height;
  const sheet = ratio(book.pages[0]!);

  return async (pageIndex: number, element: HTMLElement, { signal }: PageContext) => {
    const page = book.pages[pageIndex]!;
    const doc = element.ownerDocument;
    if (book.lang) element.lang = book.lang;

    // A page with other proportions is centered, not stretched. Hotspots follow the image.
    const box = doc.createElement('div');
    box.className = 'ff-box';
    const wide = Math.min(1, ratio(page) / sheet);
    const tall = Math.min(1, sheet / ratio(page));
    box.style.cssText = `width:${wide * 100}%;height:${tall * 100}%;left:${(1 - wide) * 50}%;top:${(1 - tall) * 50}%`;
    element.append(box);

    const image = () => {
      const img = doc.createElement('img');
      img.decoding = 'async';
      signal.addEventListener('abort', () => {
        // Cancels the download and frees the memory.
        img.onload = img.onerror = null;
        img.removeAttribute('srcset');
        img.removeAttribute('src');
      });
      box.append(img);
      return img;
    };
    const images = (page.images ?? []).filter((i) => i.use !== 'zoom').sort((a, b) => a.width - b.width);
    let ready: Promise<void> | undefined;
    if (images.length) {
      // The smallest one shows while the good one arrives, so the page is never empty.
      const low = images.length > 1 ? image() : null;
      if (low) {
        low.alt = '';
        low.src = resolveUrl(images[0]!.src, base);
      }
      const img = image();
      img.alt = page.alt ?? '';
      if (low) img.className = 'ff-loading';
      // Above 2.4 pixels per point the eye gains nothing and the memory doubles. `sizes` goes before `srcset`.
      host.onWidth((w) => {
        const dpr = doc.defaultView!.devicePixelRatio || 1;
        img.sizes = `${Math.ceil((w * wide * Math.min(dpr, 2.4)) / dpr)}px`;
      }, signal);
      let settled = false;
      ready = new Promise<void>((done, fail) => {
        // These stay: a wider screen can ask for another size later, and that one can fail too.
        img.onload = async () => {
          // Decoded before it covers the small one, so it does not blink.
          await img.decode().catch(() => {});
          img.className = '';
          if (low) low.style.visibility = 'hidden';
          settled = true;
          done();
        };
        img.onerror = () => {
          if (low) {
            img.className = 'ff-loading';
            low.style.visibility = '';
          }
          const error = new Error(`foliflip: could not load an image of page ${pageIndex + 1}: ${img.currentSrc}`);
          if (settled) return host.onError(error, pageIndex);
          settled = true;
          fail(error);
        };
      });
      img.srcset = images.map((i) => `${resolveUrl(i.src, base).replace(/,$/, '%2C')} ${i.width}w`).join();
    }
    if (page.text) {
      const text = doc.createElement('p');
      text.className = 'ff-text';
      text.textContent = page.text;
      box.append(text);
    }
    for (const plugin of host.plugins)
      plugin.renderPage?.({ page, pageIndex, element: box, signal, resolve: (url) => resolveUrl(url, base), goToId: host.goToId, tap: host.tap });
    return ready;
  };
}
