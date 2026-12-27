import type { FlipBookOptions, RenderContext } from 'foliflip';
import { readLinks, type Place } from './links.ts';

/** What openPdf needs from the PDF.js module. */
export type PdfJs = Pick<typeof import('pdfjs-dist'), 'getDocument' | 'GlobalWorkerOptions'>;

export interface OpenPdfOptions {
  /** Address of `pdfjs-dist/legacy/build/pdf.worker.min.mjs`. */
  workerSrc: string | URL;
  /** Address of `pdfjs-dist/legacy/build/pdf.renderer.min.mjs`. With it, pages are drawn in a worker and the sheet stays smooth. */
  rendererSrc?: string | URL;
  /** Folder with `wasm`, `cmaps`, `standard_fonts` and `iccs` of the same version of pdfjs-dist. Without them some photos are blank, with no error. */
  assetsUrl: string | URL;
  /** When it is missing or wrong, openPdf fails with an error named PasswordException. */
  password?: string;
  /** The links of the file work: the ones to its pages, and http, https, mailto and tel. Web pages open in another tab. Default: true. */
  links?: boolean;
  /** Stops opening the file. */
  signal?: AbortSignal;
  /** Bytes read so far. The total is 0 when the server does not say it. */
  onProgress?: (loaded: number, total: number) => void;
  /** The PDF.js module, for pages without a bundler. Default: `pdfjs-dist/legacy/build/pdf.mjs`. */
  pdfjs?: PdfJs;
}

export interface PdfFile {
  pageCount: number;
  /** Goes to createFlipBook as it is, or with other options. */
  source: Required<Pick<FlipBookOptions, 'pageCount' | 'pageAspectRatio' | 'renderPage' | 'renderZoom'>>;
  /** Frees the memory of the file. Call it after destroying the viewer, or when another file replaces this one. */
  close(): Promise<void>;
}

interface Job {
  element: HTMLElement;
  run: () => Promise<void>;
}

const ZOOM_WIDTH = 2160;
const MAX_AREA = 16e6; // the largest canvas that Safari accepts on a phone

/** Opens a PDF from the device or from an address. Nothing is uploaded. */
export async function openPdf(file: Blob | string | URL, options: OpenPdfOptions): Promise<PdfFile> {
  const { signal } = options;
  const absolute = (url: string | URL) => new URL(url, document.baseURI).href;
  const assets = absolute(options.assetsUrl).replace(/\/?$/, '/');
  signal?.throwIfAborted();
  let task: ReturnType<PdfJs['getDocument']> | undefined;
  const stop = () => void task?.destroy();
  try {
    const pdfjs = options.pdfjs ?? ((await import('pdfjs-dist/legacy/build/pdf.mjs')) as PdfJs);
    pdfjs.GlobalWorkerOptions.workerSrc = absolute(options.workerSrc);
    // WebKit on Linux loses the photos there, with no error. Safari does not.
    if (options.rendererSrc && !(/Apple/.test(navigator.vendor) && /Linux/.test(navigator.platform))) pdfjs.GlobalWorkerOptions.rendererSrc = absolute(options.rendererSrc);
    const from = file instanceof Blob ? { data: new Uint8Array(await file.arrayBuffer()) } : { url: absolute(file) };
    signal?.throwIfAborted();
    task = pdfjs.getDocument({
      ...from,
      password: options.password,
      wasmUrl: `${assets}wasm/`,
      cMapUrl: `${assets}cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${assets}standard_fonts/`,
      iccUrl: `${assets}iccs/`,
    });
    signal?.addEventListener('abort', stop);
    if (options.onProgress) task.onProgress = ({ loaded, total }: { loaded: number; total: number }) => options.onProgress!(loaded, total || 0);
    const pdf = await task.promise;
    const first = await pdf.getPage(1).catch((cause) => {
      if (/Response/.test(cause.name)) throw cause;
      // PDF.js only says that the request is not valid.
      throw Object.assign(new Error('foliflip: this PDF has no pages, or the first one is damaged', { cause }), { name: 'InvalidPDFException' });
    });
    signal?.throwIfAborted();
    const { width, height } = first.getViewport({ scale: 1 });
    return { pageCount: pdf.numPages, source: { pageCount: pdf.numPages, pageAspectRatio: width / height, ...painter(pdf, options.links !== false) }, close: () => task!.destroy() };
  } catch (error) {
    stop();
    signal?.throwIfAborted();
    if (old && !/Password|InvalidPDF|Response/.test((error as Error).name))
      throw new Error('foliflip: this browser is too old to open PDF files', { cause: error });
    throw error;
  } finally {
    signal?.removeEventListener('abort', stop);
  }
}

type Pdf = Awaited<ReturnType<PdfJs['getDocument']>['promise']>;

function painter(pdf: Pdf, links: boolean): Pick<PdfFile['source'], 'renderPage' | 'renderZoom'> {
  // One page at a time, the visible ones first: a phone has no memory for more.
  const jobs: Job[] = [];
  let busy = false;
  async function work() {
    if (busy) return;
    busy = true;
    while (jobs.length) {
      const i = Math.max(0, jobs.findIndex((job) => !job.element.closest('[inert]')));
      await jobs.splice(i, 1)[0]!.run();
    }
    busy = false;
  }

  /** Draws a page in place of what the element has. If it is cancelled, it just ends. */
  const draw = (index: number, element: HTMLElement, signal: AbortSignal, pixels: () => number) =>
    new Promise<void>((done, fail) => {
      const run = async () => {
        const gone = () => signal.aborted || pdf.loadingTask.destroyed;
        let stop: (() => void) | undefined;
        let canvas: HTMLCanvasElement | undefined;
        try {
          if (gone()) return;
          const page = await pdf.getPage(index + 1);
          const px = pixels();
          if (gone() || !px) return; // hidden, it has no size
          const { width, height } = page.getViewport({ scale: 1 });
          canvas = element.ownerDocument.createElement('canvas');
          // A tall page is narrower than the sheet: it fits inside with its own proportions.
          const narrow = Math.min(1, (width * element.clientHeight) / (height * element.clientWidth) || 1);
          const scale = Math.min((px * narrow) / width, Math.sqrt(MAX_AREA / (width * height)));
          const viewport = page.getViewport({ scale });
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const task = page.render({ canvas, viewport });
          stop = () => task.cancel();
          signal.addEventListener('abort', stop);
          try {
            await task.promise;
          } finally {
            page.cleanup();
          }
          const picture = await toImage(canvas);
          if (gone()) return;
          picture.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain';
          element.querySelector(':scope>img,:scope>canvas')?.remove();
          element.prepend(picture);
        } catch (error) {
          if (!gone()) return fail(error);
        } finally {
          if (stop) signal.removeEventListener('abort', stop);
          // Safari keeps the memory otherwise.
          if (canvas && canvas.parentNode !== element) canvas.width = canvas.height = 0;
          done();
        }
      };
      jobs.push({ element, run });
      // Later, when the viewer has said which pages are hidden.
      queueMicrotask(work);
    });

  // Above 2.4 pixels per point the eye gains nothing and the memory doubles.
  const screen = (element: HTMLElement) => element.clientWidth * Math.min(element.ownerDocument.defaultView!.devicePixelRatio || 1, 2.4);

  const language = pdf.getMetadata().then(({ info }) => (info as { Language?: string }).Language, () => undefined);

  /** The words of the page, for screen readers. A scanned PDF has none. */
  async function write(index: number, text: HTMLElement) {
    const { items } = await (await pdf.getPage(index + 1)).getTextContent();
    let words = '';
    let line = 0;
    for (const item of items) {
      if (!('str' in item)) continue;
      // Some files change line without saying so, and two words would be read as one.
      if (item.str.trim()) {
        if (item.transform[5] !== line && /\S$/.test(words)) words += '\n';
        line = item.transform[5];
      }
      words += item.str + (item.hasEOL ? '\n' : '');
    }
    text.textContent = words;
    const lang = await language;
    if (lang) text.lang = lang;
  }

  /** The links of the page, over the picture and with its proportions. */
  async function connect(index: number, element: HTMLElement, { signal, goTo }: RenderContext) {
    const page = await pdf.getPage(index + 1);
    const found = await readLinks(pdf, page);
    const lang = await language;
    if (signal.aborted || !found.length) return;
    const { width, height } = page.getViewport({ scale: 1 });
    const doc = element.ownerDocument;
    const box = doc.createElement('div');
    // Above the enlarged picture too, that would hide which one has the focus.
    box.style.cssText = `position:absolute;inset:0;margin:auto;z-index:1;width:min(100cqw,${(width / height) * 100}cqh);height:min(100cqh,${(height / width) * 100}cqw)`;
    if (lang) box.lang = lang;
    for (const { to, label, lines, ...whole } of found) {
      const add = ({ x, y, w, h }: Place) => {
        const el =
          typeof to === 'string'
            ? Object.assign(doc.createElement('a'), { href: to, target: /^http/i.test(to) ? '_blank' : '', rel: 'noopener' })
            : Object.assign(doc.createElement('button'), { type: 'button', onclick: () => goTo(to) });
        el.className = 'ff-hotspot';
        // The ring goes around a line of text, that it would cover, and inside of what is large or near an edge, that would cut it.
        el.style.cssText = `position:absolute;padding:0;border:0;background:none;outline-offset:${h < 0.1 && Math.min(x, y, 1 - x - w, 1 - y - h) > 0.02 ? '0;--ff-halo: ' : '-3px'};cursor:pointer;left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%`;
        box.append(el);
        return el;
      };
      const el = add(whole);
      el.setAttribute('aria-label', label);
      if (!lines[1]) continue;
      // In several lines, the whole is for the keyboard and screen readers. The mouse and the finger only find the words.
      el.style.pointerEvents = 'none';
      for (const line of lines) Object.assign(add(line), { tabIndex: -1, ariaHidden: 'true', onfocus: () => el.focus({ preventScroll: true }) });
    }
    element.append(box);
  }

  return {
    renderPage(index, element, context) {
      const { signal } = context;
      element.style.position = 'relative';
      element.style.containerType = 'size';
      const win = element.ownerDocument.defaultView!;
      const wanted = () => screen(element);
      let drawn = wanted();
      let timer = 0;
      const text = element.ownerDocument.createElement('p');
      text.className = 'ff-text';
      const ready = draw(index, element, signal, () => (drawn = wanted()));
      // After the picture, that does not wait for them. Also when the picture fails: they are still useful.
      const rest = async () => {
        if (!signal.aborted) await write(index, text).then(() => signal.aborted || element.append(text), () => {});
        if (!signal.aborted && links) await connect(index, element, context).catch(() => {});
      };
      ready.then(rest, rest);
      // A phone on its side needs a larger picture. The old one stays meanwhile.
      const observer = new ResizeObserver(() => {
        win.clearTimeout(timer);
        timer = win.setTimeout(() => {
          if (wanted() > drawn * 1.1) draw(index, element, signal, () => (drawn = wanted())).catch(() => {});
        }, 200);
      });
      observer.observe(element);
      signal.addEventListener('abort', () => {
        observer.disconnect();
        win.clearTimeout(timer);
        element.replaceChildren();
      });
      return ready;
    },
    renderZoom: (index, element, { signal }) => draw(index, element, signal, () => Math.max(ZOOM_WIDTH, screen(element) * 1.5)),
  };
}

// URL.parse arrived with the oldest browsers that PDF.js supports. Read now, because PDF.js adds it to the others.
const old = !('parse' in URL);

let format: string | null | undefined;

/** An image weighs less than a canvas for the graphics card, and phones do not freeze with many. */
async function toImage(canvas: HTMLCanvasElement): Promise<HTMLElement> {
  const doc = canvas.ownerDocument;
  if (format === undefined) {
    // Some browsers change what is read from a canvas, against tracking: there, the canvas stays. Safari has no WebP.
    const probe = doc.createElement('canvas');
    probe.width = probe.height = 4;
    const context = probe.getContext('2d', { willReadFrequently: true })!;
    const color = [200, 100, 50, 255];
    context.fillStyle = 'rgb(200,100,50)';
    context.fillRect(0, 0, 4, 4);
    const faithful = context.getImageData(0, 0, 4, 4).data.every((v, i) => Math.abs(v - color[i % 4]!) < 4);
    format = !faithful ? null : probe.toDataURL('image/webp').startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
  }
  const blob = format && (await new Promise<Blob | null>((done) => canvas.toBlob(done, format!, 0.9)));
  if (!blob) return canvas;
  const url = URL.createObjectURL(blob);
  const img = doc.createElement('img');
  img.alt = '';
  img.src = url;
  try {
    await img.decode();
    return img;
  } catch {
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}
