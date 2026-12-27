import type { FlipBookPlugin } from './types.ts';

export interface HotspotsOptions {
  /** Where web links open. Default: "_self", the same tab. */
  target?: '_self' | '_blank';
}

/** Turns the hotspots of the book into real links and buttons over the page. */
export function hotspots({ target = '_self' }: HotspotsOptions = {}): FlipBookPlugin {
  return {
    name: 'hotspots',
    renderPage({ page, pageIndex, element, signal, resolve, goToId, tap }) {
      for (const hotspot of page.hotspots ?? []) {
        const { href, label, x, y, w, h } = hotspot;
        const jump = href?.[0] === '#' ? href.slice(1) : null;
        const url = href && jump === null ? resolve(href) : null;
        const doc = element.ownerDocument;
        let el: HTMLElement;
        if (url) {
          const link = (el = doc.createElement('a'));
          link.href = url;
          if (target === '_blank' && /^https?:/i.test(url)) {
            link.target = target;
            link.rel = 'noopener';
          }
        } else (el = doc.createElement('button')).setAttribute('type', 'button');
        el.className = 'ff-hotspot';
        el.setAttribute('aria-label', label);
        el.style.cssText = `position:absolute;box-sizing:border-box;padding:0;border:0;border-radius:4px;outline-offset:-3px;background:none;-webkit-tap-highlight-color:#0002;cursor:pointer;left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%`;
        // Not :hover, which stays on after a tap.
        el.addEventListener('pointerenter', (e) => {
          if (e.pointerType === 'mouse') el.style.background = '#8883';
        }, { signal });
        el.addEventListener('pointerleave', () => (el.style.background = 'none'), { signal });
        el.addEventListener('click', (e) => {
          let open = true;
          tap({
            hotspot,
            pageIndex,
            href: url,
            preventDefault() {
              open = false;
              e.preventDefault();
            },
          });
          // The app may have changed the book.
          if (open && jump !== null && !signal.aborted) goToId(jump);
        }, { signal });
        element.append(el);
      }
    },
  };
}
