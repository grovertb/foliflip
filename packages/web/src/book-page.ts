import { resolveUrl, type Book, type BookPage } from '@foliflip/fold/book';
import type { FlipBookPlugin, HotspotTap, PageContext } from './types.ts';

interface Host {
  plugins: FlipBookPlugin[];
  /** Calls back with the width of the sheet, now and when it changes. */
  onWidth: (callback: (width: number) => void, signal: AbortSignal) => void;
  goToId: (pageId: string) => void;
  tap: (event: HotspotTap) => void;
  /** Its good image arrived. */
  onReady: (pageIndex: number) => void;
  onError: (error: unknown, pageIndex: number) => void;
}

/** Returns the renderPage of a book made of images. */
export function bookPages(book: Book, base: string, host: Host) {
  const ratio = (p: BookPage) => p.width / p.height;
  const sheet = ratio(book.pages[0]!);
  /** Addresses that failed, as the browser writes them. */
  const lost = new Set<string>();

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

    /** `show` gives it its addresses, and `fail` runs when one cannot be had. */
    const image = (show: () => void, fail?: () => void) => {
      const img = doc.createElement('img');
      img.decoding = 'async';
      const clear = () => {
        img.removeAttribute('srcset');
        img.removeAttribute('src');
      };
      signal.addEventListener('abort', () => {
        // Cancels the download and frees the memory.
        img.onload = img.onerror = null;
        clear();
      });
      img.onerror = () => {
        const url = img.currentSrc;
        img.className = 'ff-loading'; // or a broken picture shows
        const failed = () => {
          if (signal.aborted) return;
          lost.add(url);
          fail?.();
        };
        if (!lost.delete(url)) return failed();
        // Twice: the browser may keep that answer, as with a 404. It is asked for past its cache.
        fetch(url, { cache: 'reload', mode: 'no-cors', signal }).then(() => {
          if (signal.aborted) return;
          clear(); // or some browsers may not ask again for the same
          show();
        }, failed);
      };
      box.append(img);
      return img;
    };
    const images = (page.images ?? []).filter((i) => i.use !== 'zoom').sort((a, b) => a.width - b.width);
    let ready: Promise<void> | undefined;
    if (images.length) {
      const urls = images.map((i) => resolveUrl(i.src, base));
      // The smallest one shows while the good one arrives, so the page is never empty.
      const first = () => {
        low!.className = '';
        low!.src = urls[0]!;
      };
      const low = urls[1] ? image(first) : null;
      if (low) {
        low.alt = '';
        first();
      }
      ready = new Promise<void>((done) => {
        const show = () => void (img.srcset = images.map((i, k) => `${urls[k]!.replace(/,$/, '%2C')} ${i.width}w`).join());
        const img = image(show, () => {
          if (low) low.style.visibility = '';
          host.onError(new Error(`foliflip: could not load an image of page ${pageIndex + 1}: ${img.currentSrc}`), pageIndex);
        });
        img.alt = page.alt ?? '';
        img.className = 'ff-loading';
        // These stay: a wider screen can ask for another size later, and that one can fail too.
        img.onload = async () => {
          // Decoded before it covers the small one, so it does not blink.
          await img.decode().catch(() => {});
          img.className = '';
          if (low) low.style.visibility = 'hidden';
          host.onReady(pageIndex);
          done();
        };
        // Above 2.4 pixels per point the eye gains nothing and the memory doubles. `sizes` goes before `srcset`.
        host.onWidth((w) => {
          const dpr = doc.defaultView!.devicePixelRatio || 1;
          img.sizes = `${Math.ceil((w * wide * Math.min(dpr, 2.4)) / dpr)}px`;
        }, signal);
        show();
      });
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
