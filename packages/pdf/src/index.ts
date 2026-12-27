import type { FlipBookBaseOptions, RenderContext } from 'foliflip';
import { readLinks, type Place } from './links.ts';

/** What openPdf needs from the PDF.js module. */
export type PdfJs = Pick<typeof import('pdfjs-dist'), 'getDocument' | 'GlobalWorkerOptions' | 'PDFWorker'>;

export interface OpenPdfOptions {
  /** Address of `pdfjs-dist/legacy/build/pdf.worker.min.mjs`. */
  workerSrc: string | URL;
  /** Address of `pdfjs-dist/legacy/build/pdf.renderer.min.mjs`. With it, pages are drawn in a worker and the sheet stays smooth. */
  rendererSrc?: string | URL;
  /** Folder with `wasm`, `cmaps`, `standard_fonts` and `iccs` of the same version of pdfjs-dist. Without them some photos are blank, with no error. */
  assetsUrl: string | URL;
  /** When it is missing or wrong, openPdf fails with the reason `password-needed` or `password-wrong`. */
  password?: string;
  /** The links of the file work: the ones to its pages, and http, https, mailto and tel. Default: true. */
  links?: boolean;
  /** Where web links open. Default: "_self", the same tab. */
  linkTarget?: '_self' | '_blank';
  /** Someone uses a link that leaves the book. */
  onLinkTap?: (event: PdfLinkTap) => void;
  /** Milliseconds without receiving anything of the file before it gives up. 0 or Infinity waits forever. Default: 30000. */
  timeout?: number;
  /** Stops opening the file. It fails with the reason of the signal, by default an AbortError. */
  signal?: AbortSignal;
  /** Bytes read so far. The total is 0 when it is not known. An error thrown here is reported, and the file still opens. */
  onProgress?: (loaded: number, total: number) => void;
  /** The PDF.js module, for pages without a bundler. Default: `pdfjs-dist/legacy/build/pdf.mjs`. */
  pdfjs?: PdfJs;
}

export interface PdfLinkTap {
  /** Complete address of the link. */
  href: string;
  pageIndex: number;
  /** Stops the browser from opening the link. */
  preventDefault(): void;
}

/**
 * - `password-needed`, `password-wrong`
 * - `invalid-file`: it is not a PDF, it is cut or damaged, or it has no pages
 * - `server`: it did not give the file, and `status` says why
 * - `connection`: it could not be made, or it was lost
 * - `old-browser`: PDF.js does not work in it
 * - `unknown`: anything else, such as a wrong `workerSrc`. See `cause`
 */
export type PdfErrorReason = 'password-needed' | 'password-wrong' | 'invalid-file' | 'server' | 'connection' | 'old-browser' | 'unknown';

/** Why openPdf could not open a file, or a page of it did not arrive later. */
export class PdfError extends Error {
  readonly reason: PdfErrorReason;
  /** The HTTP status, when the reason is `server`. */
  readonly status?: number;
  constructor(reason: PdfErrorReason, cause: unknown) {
    const { message, status } = cause as { message?: string; status?: number };
    super(`foliflip: could not read the PDF, ${reason}: ${message}`, { cause });
    this.name = 'PdfError';
    this.reason = reason;
    if (reason === 'server') this.status = status;
  }
}

export interface PdfFile {
  pageCount: number;
  /** Goes to createFlipBook as it is, or with other options. */
  source: Required<Pick<FlipBookBaseOptions, 'pageCount' | 'pageAspectRatio' | 'renderPage' | 'renderZoom'>>;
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
  const { signal, timeout = 30000 } = options;
  const absolute = (url: string | URL) => new URL(url, document.baseURI).href;
  const assets = absolute(options.assetsUrl).replace(/\/?$/, '/');
  signal?.throwIfAborted();
  const remote = !(file instanceof Blob);
  /** If the file in use is whole: nothing else of it can be lost. */
  let current = { whole: !remote };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let quiet: (() => void) | undefined;
  /** Starts again with everything that arrives. */
  const wait = () => {
    clearTimeout(timer);
    // A longer time than the browser can count would end at once.
    if (quiet && !current.whole && timeout && timeout < 2 ** 31) timer = setTimeout(quiet, timeout);
  };
  /** From here on, `end` runs if nothing arrives for a while. Without it, nobody waits. */
  const patience = (end?: () => void) => {
    quiet = end;
    wait();
  };

  const load = async (signal?: AbortSignal): Promise<Loaded> => {
    const before = current;
    const now = (current = { whole: !remote });
    let worker: InstanceType<PdfJs['PDFWorker']> | undefined;
    let task: ReturnType<PdfJs['getDocument']> | undefined;
    let lost = false;
    let leave!: (error: Error) => void;
    // While PDF.js waits for the server, it does not answer to destroy(). Nor do the pages of a file that is closed.
    const stopped = new Promise<never>((_, fail) => (leave = fail));
    stopped.catch(() => {});
    const stop = async () => {
      leave(new Error('nothing more arrived'));
      await task?.destroy();
      worker?.destroy();
    };
    try {
      const pdfjs = options.pdfjs ?? ((await import('pdfjs-dist/legacy/build/pdf.mjs')) as PdfJs);
      pdfjs.GlobalWorkerOptions.workerSrc = absolute(options.workerSrc);
      // WebKit on Linux loses the photos there, with no error. Safari does not.
      if (options.rendererSrc && !(/Apple/.test(navigator.vendor) && /Linux/.test(navigator.platform))) pdfjs.GlobalWorkerOptions.rendererSrc = absolute(options.rendererSrc);
      const from = file instanceof Blob ? { data: new Uint8Array(await file.arrayBuffer()) } : { url: absolute(file) };
      signal?.throwIfAborted();
      const mine = (worker = new pdfjs.PDFWorker());
      // PDF.js only tells when a piece is complete. But its worker answers to each part of it, so a slow one is not taken for a lost one.
      mine.promise.then(() => mine.port?.addEventListener('message', wait), () => {});
      task = pdfjs.getDocument({
        ...from,
        worker,
        password: options.password,
        wasmUrl: `${assets}wasm/`,
        cMapUrl: `${assets}cmaps/`,
        cMapPacked: true,
        standardFontDataUrl: `${assets}standard_fonts/`,
        iccUrl: `${assets}iccs/`,
      });
      signal?.addEventListener('abort', stop);
      task.onProgress = ({ loaded, total }: { loaded: number; total: number }) => {
        now.whole = !remote || loaded === total; // it only has to be read. PDF.js ends with both equal
        wait();
        if (again) return;
        try {
          // A compressed file is larger than what the server says: that total is not of these bytes.
          options.onProgress?.(loaded, loaded > total ? 0 : total || 0);
        } catch (error) {
          reportError(error); // it is of the app, and PDF.js would take it for one of the connection
        }
      };
      patience(() => {
        lost = true;
        void stop();
      });
      const pdf = await Promise.race([task.promise, stopped]);
      const first = await Promise.race([pdf.getPage(1), stopped]).catch((cause) => {
        if (lost || (remote && cutOff(cause))) throw cause;
        // PDF.js only says that the request is not valid.
        throw Object.assign(new Error('it has no pages, or the first one is damaged', { cause }), { name: 'InvalidPDFException' });
      });
      signal?.throwIfAborted();
      const language = pdf.getMetadata().then(({ info }) => (info as { Language?: string }).Language, () => undefined);
      return { pdf, first, language, stopped, stop };
    } catch (error) {
      current = before;
      void stop();
      signal?.throwIfAborted();
      throw new PdfError(lost ? 'connection' : reasonOf(error as Error, file), error);
    } finally {
      patience();
      signal?.removeEventListener('abort', stop);
    }
  };
  let again = false;
  const opened = await load(signal);
  again = true;
  const { width, height } = opened.first.getViewport({ scale: 1 });
  const pageCount = opened.pdf.numPages;
  const { close, ...draws } = painter(opened, { load, patience, whole: () => current.whole }, options);
  return { pageCount, source: { pageCount, pageAspectRatio: width / height, ...draws }, close };
}

/** What fails in the network is a TypeError in every browser. What is wrong in the file is not. */
const cutOff = (error: { name?: string; details?: string }) => /Response/.test(error.name!) || /^TypeError/.test(error.details!);

/** The names of PDF.js stay here: they can change with its version. */
function reasonOf({ name, code }: Error & { code?: number }, file: unknown): PdfErrorReason {
  if (name === 'PasswordException') return code === 2 ? 'password-wrong' : 'password-needed';
  if (name === 'InvalidPDFException') return 'invalid-file';
  if (name === 'ResponseException') return 'server';
  if (old) return 'old-browser';
  return name === 'UnknownErrorException' && !(file instanceof Blob) ? 'connection' : 'unknown';
}

type Pdf = Awaited<ReturnType<PdfJs['getDocument']>['promise']>;

interface Loaded {
  pdf: Pdf;
  first: Awaited<ReturnType<Pdf['getPage']>>;
  language: Promise<string | undefined>;
  /** Fails when the file is closed: what was asked from it gets no answer. */
  stopped: Promise<never>;
  stop: () => Promise<void>;
}

interface Source {
  load: (signal: AbortSignal) => Promise<Loaded>;
  patience: (end?: () => void) => void;
  whole: () => boolean;
}

function painter(file: Loaded, { load, patience, whole }: Source, { links = true, linkTarget, onLinkTap }: OpenPdfOptions): Pick<PdfFile['source'], 'renderPage' | 'renderZoom'> & Pick<PdfFile, 'close'> {
  // One page at a time, the visible ones first: a phone has no memory for more.
  const jobs: Job[] = [];
  let busy: Job | undefined;
  const hidden = (job: Job) => job.element.closest('[inert]');
  async function work() {
    if (busy) {
      // A hidden page may wait for a piece that was lost: it does not hold a visible one.
      if (!whole() && hidden(busy) && !jobs.every(hidden)) halt?.(true);
      return;
    }
    while (jobs.length) {
      busy = jobs.splice(Math.max(0, jobs.findIndex((job) => !hidden(job))), 1)[0]!;
      await busy.run();
    }
    busy = undefined;
  }

  // PDF.js does not ask twice for a piece of the file that was lost: only opening the file again gets it.
  const life = new AbortController();
  let opening = false;
  let stale = false;
  /** Pages that failed since the file was opened. */
  const lost = new Set<number>();
  /** Ends the job that is running. With `true`, it waits for its turn again. */
  let halt: ((again?: boolean) => void) | undefined;
  async function reopen(signal: AbortSignal) {
    opening = true;
    stale = false;
    try {
      const old = file;
      file = await load(signal);
      lost.clear();
      void old.stop();
    } finally {
      opening = false;
    }
  }
  /** The connection is back, or someone wants to try again. */
  const renew = () => {
    if (whole()) return;
    stale = true;
    halt?.(true);
  };

  /** Draws a page in place of what the element has. False if there was no need, or no room. */
  const draw = (index: number, element: HTMLElement, signal: AbortSignal, pixels: () => number) =>
    new Promise<boolean>((done, fail) => {
      const gone = () => signal.aborted || life.signal.aborted;
      const run = async (): Promise<void> => {
        let task: { cancel(): void } | undefined;
        let canvas: HTMLCanvasElement | undefined;
        let repeat = false;
        let drawn = false;
        let leave!: (error: Error) => void;
        const halted = new Promise<never>((_, no) => (leave = no));
        halted.catch(() => {});
        const reopening = new AbortController();
        const end = () => {
          leave(new PdfError('connection', new Error('nothing more arrived')));
          task?.cancel();
          reopening.abort(); // the old file is still open
        };
        halt = (again = false) => {
          repeat = again;
          end();
        };
        signal.addEventListener('abort', end);
        try {
          if (gone()) return;
          if (stale || lost.has(index)) await reopen(reopening.signal);
          patience(end);
          const page = await Promise.race([file.pdf.getPage(index + 1), halted]);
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
          const render = (task = page.render({ canvas, viewport }));
          try {
            await Promise.race([render.promise, halted]);
          } finally {
            page.cleanup();
          }
          patience();
          const picture = await toImage(canvas);
          if (gone()) return;
          picture.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain';
          element.querySelector(':scope>img,:scope>canvas')?.remove();
          element.prepend(picture);
          drawn = true;
        } catch (error) {
          if (gone() || repeat) return;
          if (!whole()) lost.add(index);
          fail(!whole() && cutOff(error as Error) ? new PdfError('connection', error) : error);
        } finally {
          patience();
          halt = undefined;
          signal.removeEventListener('abort', end);
          // Safari keeps the memory otherwise.
          if (canvas && canvas.parentNode !== element) canvas.width = canvas.height = 0;
          if (repeat && !gone()) jobs.push(job);
          else done(drawn);
        }
      };
      const job = { element, run };
      jobs.push(job);
      if (lost.has(index) && !opening) renew();
      // Later, when the viewer has said which pages are hidden.
      queueMicrotask(work);
    });

  // Above 2.4 pixels per point the eye gains nothing and the memory doubles.
  const screen = (element: HTMLElement) => element.clientWidth * Math.min(element.ownerDocument.defaultView!.devicePixelRatio || 1, 2.4);

  /** The words of the page, for screen readers. A scanned PDF has none. */
  async function write({ pdf, language }: Loaded, index: number, text: HTMLElement) {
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
  async function connect(from: Loaded, index: number, element: HTMLElement, { signal, goTo }: RenderContext) {
    const { pdf, language } = from;
    const page = await pdf.getPage(index + 1);
    const found = await readLinks(pdf, page);
    const lang = await language;
    if (signal.aborted || from !== file || !found.length) return;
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
            ? Object.assign(doc.createElement('a'), {
                href: to,
                ...(linkTarget === '_blank' && /^http/i.test(to) && { target: linkTarget, rel: 'noopener' }),
                onclick: (e: Event) => onLinkTap?.({ href: to, pageIndex: index, preventDefault: () => e.preventDefault() }),
              })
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
      let paint!: () => void;
      const text = element.ownerDocument.createElement('p');
      text.className = 'ff-text';
      // Hidden, it draws nothing, and it is ready when it shows and gets its picture.
      const ready = new Promise<void>((done, fail) => {
        paint = () => void draw(index, element, signal, () => (drawn = wanted())).then((ok) => ok && done(), (error) => {
          fail(error);
          // The viewer asks for the page again. The picture it had, if any, stays.
          if (!element.querySelector(':scope>img,:scope>canvas')) drawn = Infinity;
        });
      });
      paint();
      // After the picture, that does not wait for them. Also when the picture fails: they are still useful.
      const rest = async () => {
        const from = file;
        const both = async () => {
          if (!signal.aborted) await write(from, index, text).then(() => signal.aborted || element.append(text), () => {});
          if (!signal.aborted && links) await connect(from, index, element, context).catch(() => {});
        };
        // Its file was closed in the middle: they come from the new one.
        await Promise.race([both(), from.stopped]).catch(() => {
          if (from !== file && !signal.aborted) void rest();
        });
      };
      ready.then(rest, rest);
      // One for each page: the same function twice would leave with the first page.
      win.addEventListener('online', () => renew(), { signal });
      // A phone on its side needs a larger picture. The old one stays meanwhile.
      const observer = new ResizeObserver(() => {
        win.clearTimeout(timer);
        timer = win.setTimeout(() => {
          if (wanted() > drawn * 1.1) paint();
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
    async renderZoom(index, element, { signal }) {
      await draw(index, element, signal, () => Math.max(ZOOM_WIDTH, screen(element) * 1.5));
    },
    close() {
      life.abort();
      halt?.();
      return file.stop();
    },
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
