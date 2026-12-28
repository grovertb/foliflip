import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { emptyPdf, lockedPdf, longPdf, pagesPdf } from '../packages/pdf/test/hard-pdf.ts';
import { linksPdf } from '../packages/pdf/test/links-pdf.ts';

const pdf = fileURLToPath(new URL('../packages/pdf/', import.meta.url));
const types: Record<string, string> = { mjs: 'text/javascript', js: 'text/javascript', wasm: 'application/wasm', pdf: 'application/pdf' };

/** sample.pdf: six pages. The second one is wide and the third one has a JPEG 2000 photo with red and blue squares. */
async function open(page: Page, { options = '{}', viewport = { width: 390, height: 700 }, files = {} as Record<string, string>, origin = '' } = {}) {
  await page.setViewportSize(viewport);
  await page.route('**/fixture/**', (route) => {
    const path = new URL(route.request().url()).pathname.slice('/fixture/'.length);
    if (!path)
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><link rel="stylesheet" href="/dist/style.css"><style>body{margin:0}#v{height:100vh}</style><div id="v"></div>' });
    if (path === 'links.pdf') return route.fulfill({ contentType: types.pdf, body: linksPdf() });
    if (path in files) return route.fulfill({ contentType: types.pdf, body: Buffer.from(files[path]!, 'latin1') });
    const file = path.startsWith('pdfjs/') ? `node_modules/pdfjs-dist/${path.slice(6)}` : path === 'pdf.js' ? 'dist-test/pdf.min.js' : `test/${path}`;
    try {
      return route.fulfill({ contentType: types[path.split('.').pop()!] ?? 'application/octet-stream', body: readFileSync(pdf + file) });
    } catch {
      return route.fulfill({ status: 404 });
    }
  });
  await page.goto(`${origin}/fixture/`);
  await page.evaluate(async (options) => {
    const { createFlipBook } = await import('/dist/foliflip.min.js' as string);
    const { zoom } = await import('/dist/zoom.min.js' as string);
    const { openPdf } = await import('/fixture/pdf.js' as string);
    const pdfjs = await import('/fixture/pdfjs/legacy/build/pdf.min.mjs' as string);
    const w = window as any;
    const build = '/fixture/pdfjs/legacy/build/';
    w.log = [];
    w.openPdf = (file: Blob | string, more = {}) =>
      openPdf(file, { pdfjs, workerSrc: `${build}pdf.worker.min.mjs`, rendererSrc: `${build}pdf.renderer.min.mjs`, assetsUrl: '/fixture/pdfjs', ...new Function(`return ${options}`)(), ...more });
    w.show = (pdf: any, more = {}) => (w.viewer = createFlipBook(document.getElementById('v')!, { ...pdf.source, ...more, plugins: [zoom()], onError: (e: any) => w.log.push([e.pageIndex, String(e.error)]) }));
  }, options);
}
const start = (page: Page, index = 0) =>
  page.evaluate(async (index) => {
    const w = window as any;
    w.pdf = await w.openPdf('/fixture/sample.pdf');
    w.show(w.pdf);
    w.viewer.goTo(index, { animate: false });
  }, index);
const picture = (page: Page) => page.locator('.ff-page:not([inert]) .ff-content > img');
/** Color at a point of the visible page, from 0 to 1. */
const color = (page: Page, x: number, y: number) =>
  picture(page).evaluate((img, [x, y]) => {
    const { naturalWidth: w, naturalHeight: h } = img as HTMLImageElement;
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const context = canvas.getContext('2d')!;
    context.drawImage(img as HTMLImageElement, 0, 0);
    return [...context.getImageData(x! * w, y! * h, 1, 1).data.slice(0, 3)];
  }, [x, y]);

for (const [name, options] of [['in a worker', '{}'], ['without a renderer worker', '{ rendererSrc: undefined }']] as const)
  test(`draws the pages ${name}, with their JPEG 2000 photos`, async ({ page, browserName }) => {
    await open(page, { options });
    const workers = page.workers.bind(page);
    await start(page, 2);
    await expect(picture(page)).toBeVisible();
    expect(workers().some((w) => w.url().includes('renderer'))).toBe(name === 'in a worker' && !(browserName === 'webkit' && process.platform === 'linux'));
    // The photo begins at x 100, y 240 of 600 x 840, with squares of 100.
    const blue = await color(page, 150 / 600, 290 / 840);
    const red = await color(page, 250 / 600, 290 / 840);
    expect(blue[2], `${blue} and ${red}`).toBeGreaterThan(blue[0]! + 80);
    expect(red[0], `${blue} and ${red}`).toBeGreaterThan(red[2]! + 80);
    expect(await page.evaluate(() => (window as any).log)).toEqual([]);
  });

test('only near pages are drawn, at the size of the screen, and the large one when zooming', async ({ page }) => {
  await open(page);
  await start(page);
  await expect(page.locator('.ff-content > img')).toHaveCount(2);
  const size = await picture(page).evaluate((img) => [(img as HTMLImageElement).naturalWidth, img.clientWidth * devicePixelRatio]);
  expect(Math.abs(size[0]! - size[1]!)).toBeLessThan(2);
  await expect(page.locator('canvas')).toHaveCount(0);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  const sharp = page.locator('.ff-page > div:not(.ff-content) > img');
  await expect(sharp).toHaveCount(1);
  expect(await sharp.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(2150);
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await expect(sharp).toHaveCount(0);
  await expect(picture(page)).toBeVisible();
});

test('a wide page is centered with its own proportions', async ({ page }) => {
  await open(page);
  await start(page, 1);
  const ratio = await picture(page).evaluate((img) => (img as HTMLImageElement).naturalWidth / (img as HTMLImageElement).naturalHeight);
  expect(ratio).toBeCloseTo(1.4, 1);
  await expect(picture(page)).toHaveCSS('object-fit', 'contain');
});

test('draws again when the screen grows', async ({ page }) => {
  await open(page, { viewport: { width: 300, height: 700 } });
  await start(page);
  const width = () => picture(page).evaluate((img) => (img as HTMLImageElement).naturalWidth);
  await expect(picture(page)).toBeVisible();
  const before = await width();
  await page.setViewportSize({ width: 600, height: 1000 });
  await expect.poll(width).toBeGreaterThan(before * 1.7);
});

test('says why a file does not open, and can be stopped', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const w = window as any;
    const name = (p: Promise<unknown>) => p.then(() => 'opened', (e) => (e.name === 'PdfError' ? [e.reason, e.status] : e.name));
    const file = await (await fetch('/fixture/sample.pdf')).blob();
    const early = new AbortController();
    early.abort();
    const late = new AbortController();
    const stopped = name(w.openPdf(file, { signal: late.signal }));
    late.abort();
    const seen: number[][] = [];
    const good = await name(w.openPdf('/fixture/sample.pdf', { onProgress: (...n: number[]) => seen.push(n) }));
    return [await name(w.openPdf(new Blob(['hello']))), await name(w.openPdf('/fixture/none.pdf')), await name(w.openPdf(file, { signal: early.signal })), await stopped, good, seen.length > 0];
  });
  expect(result).toEqual([['invalid-file', undefined], ['server', 404], 'AbortError', 'AbortError', 'opened', true]);
});

test('closing a file with its viewer open reports nothing and stops its workers', async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    const w = window as any;
    const first = await w.openPdf('/fixture/sample.pdf');
    w.show(first);
    await first.close();
    w.viewer.next();
    await new Promise((done) => setTimeout(done, 300));
    w.viewer.destroy();
  });
  await expect.poll(() => page.workers().length).toBe(0);
  await start(page);
  await expect(picture(page)).toBeVisible();
  expect(await page.evaluate(() => (window as any).log)).toEqual([]);
});

test('the sharp page survives a resize, and no canvas keeps its memory', async ({ page }) => {
  await page.addInitScript(() => {
    const create = document.createElement.bind(document);
    const made: HTMLCanvasElement[] = ((window as any).made = []);
    document.createElement = ((tag: string, o: any) => {
      const el = create(tag, o);
      if (tag === 'canvas') made.push(el as HTMLCanvasElement);
      return el;
    }) as typeof document.createElement;
  });
  await open(page, { viewport: { width: 300, height: 700 } });
  await start(page);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  const sharp = page.locator('.ff-page > div:not(.ff-content) > img');
  await expect(sharp).toHaveCount(1);
  await page.setViewportSize({ width: 600, height: 1000 });
  await expect.poll(() => picture(page).evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(500);
  await expect(sharp).toHaveCount(1);
  await page.evaluate(async () => {
    for (let i = 0; i < 12; i++) {
      (window as any).viewer.goTo(i % 6, { animate: false });
      await new Promise((done) => setTimeout(done, 15));
    }
  });
  await expect(picture(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).made.filter((c: HTMLCanvasElement) => c.width > 100).length)).toBe(0);
});

test('hidden while it draws, it draws when it shows', async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    const w = window as any;
    w.show(await w.openPdf('/fixture/sample.pdf'));
    document.getElementById('v')!.style.display = 'none';
  });
  await page.waitForTimeout(400);
  await expect(page.locator('.ff-content > img')).toHaveCount(0);
  await page.evaluate(() => (document.getElementById('v')!.style.display = ''));
  await expect(picture(page)).toBeVisible();
  expect(await picture(page).evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(300);
});

test('says that the browser is too old', async ({ page }) => {
  await page.addInitScript(() => delete (URL as any).parse);
  await open(page, { options: "{ pdfjs: { GlobalWorkerOptions: {}, getDocument() { URL.parse = () => null; throw new TypeError('x is not a function'); } } }" });
  expect(await page.evaluate(() => (window as any).openPdf('/fixture/sample.pdf').catch((e: any) => [e.name, e.reason, e.cause.name]))).toEqual(['PdfError', 'old-browser', 'TypeError']);
});

test('a worker that is not there is not taken for a bad file', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page, { options: "{ workerSrc: '/fixture/none.mjs' }" });
  expect(await page.evaluate(() => (window as any).openPdf('/fixture/sample.pdf').catch((e: any) => [e.name, e.reason]))).toEqual(['PdfError', 'unknown']);
  expect(errors).toEqual([]);
});

test.describe('a connection that fails', () => {
  /** Time without data. A slow machine takes more than half a second only to start the worker. */
  const QUIET = 2500;
  const three = pagesPdf(Array(3).fill({ width: 600, height: 840 }));
  const second = three.indexOf('\n') + 1;
  const file = Buffer.from(`${three.slice(0, second)}%${' '.repeat(1.5e6)}\n${three.slice(second)}`, 'latin1');
  /** The table of this one is at its end and its only page in the middle, each in a piece of its own. */
  const apart = Buffer.from(pagesPdf(Array(3).fill({ width: 600, height: 840, content: ' '.repeat(3e5) })).replace('/Count 3 /Kids [4 0 R 6 0 R 8 0 R]', '/Count 1 /Kids [6 0 R            ]'), 'latin1');
  /** It takes half the bytes when it travels, so more arrive than the server says. */
  const packed = gzipSync(pagesPdf([{ width: 600, height: 840, content: Array.from({ length: 2e5 }, (_, i) => ((i * 2654435761) >>> 0).toString(16)).join('') }]));
  /**
   * - cut, silent, packed: sends part of the file, and then closes or says nothing more
   * - ranges: the same, but it gives any other piece that is asked for
   * - page cut, page refused, end silent: gives the pieces that are asked for, except the one with the page or with the table
   */
  type Kind = 'cut' | 'silent' | 'packed' | 'ranges' | 'page cut' | 'page refused' | 'end silent';
  const start = async (page: Page, kind: Kind) => {
    const body = /^(page|end)/.test(kind) ? apart : kind === 'packed' ? packed : file;
    const lost = kind === 'end silent' ? body.length - 1 : kind.startsWith('page') ? body.indexOf('\n6 0 obj') : -1;
    const server = createServer((req, res) => {
      if (req.url !== '/file.pdf') return void res.writeHead(404).end();
      const [from, to] = (/^bytes=(\d{1,9})-(\d{1,9})$/.exec(req.headers.range ?? '') ?? []).slice(1).map(Number);
      if (to) {
        const piece = body.subarray(from, to + 1);
        if (from! <= lost && lost <= to) {
          if (kind === 'page refused') res.destroy();
          else if (kind === 'page cut') res.writeHead(206, { 'content-length': piece.length }).write(piece.subarray(0, 1000), () => setTimeout(() => res.destroy(), 100));
          return;
        }
        return void res.writeHead(206, { 'content-length': piece.length }).end(piece);
      }
      res.writeHead(200, { 'content-length': body.length, ...(kind === 'packed' ? { 'content-encoding': 'gzip' } : (kind === 'ranges' || body === apart) && { 'accept-ranges': 'bytes' }) });
      res.write(body.subarray(0, body === apart ? 1000 : kind === 'packed' ? body.length * 0.8 : 600_000), () => kind === 'cut' && setTimeout(() => res.destroy(), 100));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    // The same address for the page and the file: browsers ask for permission otherwise.
    await page.route('**/dist/**', (route) => route.fulfill({ contentType: route.request().url().endsWith('css') ? 'text/css' : 'text/javascript', body: readFileSync(`${pdf}../web${new URL(route.request().url()).pathname}`) }));
    await open(page, { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
    return () => (server.close(), server.closeAllConnections());
  };
  /** Why it did not open, and how much had arrived. */
  const reason = (page: Page, timeout?: number) =>
    page.evaluate(async (timeout) => {
      let read = 0;
      const why = await (window as any).openPdf('/file.pdf', { timeout, onProgress: (n: number) => (read = n) }).then(() => 'opened', (e: any) => e.name + ' ' + e.reason);
      return [why, read];
    }, timeout);

  test('says so when it is cut halfway, or cannot be made', async ({ page }) => {
    const stop = await start(page, 'cut');
    const [why, read] = await reason(page);
    expect(why).toBe('PdfError connection');
    // How much was read before the cut depends on the machine.
    expect(read).toBeGreaterThan(0);
    expect(read).toBeLessThanOrEqual(600_000);
    stop();
    expect(await reason(page)).toEqual(['PdfError connection', 0]);
  });

  test('does not wait forever for a server that says nothing more', async ({ page }) => {
    const stop = await start(page, 'silent');
    expect(await reason(page, QUIET)).toEqual(['PdfError connection', 600_000]);
    await expect.poll(() => page.workers().length).toBe(0);
    // The same when the app gets tired first.
    expect(await page.evaluate(() => (window as any).openPdf('/file.pdf', { signal: AbortSignal.timeout(400) }).catch((e: Error) => e.name))).toBe('TimeoutError');
    await expect.poll(() => page.workers().length).toBe(0);
    stop();
  });

  for (const kind of ['page cut', 'page refused'] as const)
    test(`does not blame the file when the piece of its page is lost: ${kind}`, async ({ page }) => {
      const stop = await start(page, kind);
      expect((await reason(page))[0]).toBe('PdfError connection');
      stop();
    });

  test('gives up also when more bytes arrive than the server said', async ({ page }) => {
    const stop = await start(page, 'packed');
    const seen = await page.evaluate(async (timeout) => {
      const seen: number[][] = [];
      const why = await Promise.race([
        (window as any).openPdf('/file.pdf', { timeout, onProgress: (...n: number[]) => seen.push(n) }).catch((e: any) => e.reason),
        new Promise((done) => setTimeout(done, timeout * 4, 'still waiting')),
      ]);
      return { why, last: seen.at(-1)!, wrong: seen.filter(([loaded, total]) => total && loaded! > total) };
    }, QUIET);
    expect(seen.why).toBe('connection');
    // WebKit may keep part of what arrives. Past what the server said, that total was not of these bytes: it is as if it did not say it.
    expect(seen.last[0]).toBeGreaterThan(0);
    expect(seen.last[1]).toBe(seen.last[0]! > packed.length ? 0 : packed.length);
    expect(seen.wrong).toEqual([]);
    stop();
  });

  test('a very long timeout waits, as 0 does', async ({ page }) => {
    await open(page);
    for (const timeout of [Infinity, 3e9, 0])
      expect(await page.evaluate((timeout) => (window as any).openPdf('/fixture/sample.pdf', { timeout }).then((p: any) => p.pageCount, String), timeout)).toBe(6);
  });

  test('an error of onProgress is of the app: it is reported and the file opens', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await open(page);
    expect(await page.evaluate(() => (window as any).openPdf('/fixture/sample.pdf', { onProgress() { throw new Error('mine'); } }).then((p: any) => p.pageCount, String))).toBe(6);
    expect(new Set(errors)).toEqual(new Set(['mine']));
  });

  // PDF.js leaves a promise without an answer inside its worker. Playwright reports it as an error of the page, but the page does not get it.
  test('stopped while it waits for the end of the file, the page gets no other error', async ({ page }) => {
    const stop = await start(page, 'end silent');
    await page.evaluate(() => {
      const w = window as any;
      w.errors = [];
      for (const type of ['error', 'unhandledrejection']) window.addEventListener(type, (e: any) => w.errors.push(type + ' ' + (e.reason ?? e.message)));
    });
    expect((await reason(page, QUIET))[0]).toBe('PdfError connection');
    expect(await page.evaluate(() => (window as any).openPdf('/file.pdf', { signal: AbortSignal.timeout(400) }).catch((e: Error) => e.name))).toBe('TimeoutError');
    await expect.poll(() => page.workers().length).toBe(0);
    expect(await page.evaluate(() => (window as any).errors)).toEqual([]);
    stop();
  });

  test('an open file is not closed when its last part takes long', async ({ page }) => {
    const stop = await start(page, 'ranges');
    await page.evaluate(async (timeout) => {
      const w = window as any;
      w.show(await w.openPdf('/file.pdf', { timeout }), { spread: 'single' });
      await new Promise((done) => setTimeout(done, timeout * 1.5));
      w.viewer.goTo(2, { animate: false });
    }, QUIET);
    await expect(page.locator('.ff-page:not([inert]) .ff-text')).toHaveText('Page 3');
    expect(await page.evaluate(() => (window as any).log)).toEqual([]);
    stop();
  });
});

test.describe('a connection lost after opening', () => {
  // With the processor busy, the browser may take seconds to draw a page that is already here.
  test.slow();
  const SOON = { timeout: 20_000 };
  /** Each page is in pieces of its own, and comes when it is drawn. */
  const long = Buffer.from(pagesPdf(Array.from({ length: 6 }, (_, i) => ({ width: 600, height: 840, content: `BT /F 24 Tf 20 800 Td (Page ${i + 1}) Tj ET\n${' '.repeat(4e5)}` }))), 'latin1');
  const packed = gzipSync(long);
  /**
   * Gives everything, closes every connection, or says nothing about the pieces of the third page.
   * - mute: says nothing about anything
   * - slow: gives the pieces of the third page little by little, with more()
   * - portal: answers with a web page, as the Wi-Fi of a hotel
   * - whole: sends it at once and compressed, so its size is not the one that the server says
   */
  type Mood = 'fine' | 'down' | 'silent' | 'mute' | 'slow' | 'portal' | 'whole';
  const serve = async (page: Page, options = '{}', mood: Mood = 'fine') => {
    const net = { mood, quiet: 0, opened: 0, slow: [] as ((all?: boolean) => void)[], stop: () => {} };
    const [begin, end] = [long.indexOf('\n8 0 obj'), long.indexOf('\n10 0 obj')];
    const server = createServer((req, res) => {
      if (req.url !== '/file.pdf') return void res.writeHead(404).end();
      if (net.mood === 'down') return void res.destroy();
      if (net.mood === 'portal') return void res.writeHead(200, { 'content-type': 'text/html' }).end('<h1>Welcome</h1>');
      const [from, to] = (/^bytes=(\d{1,9})-(\d{1,9})$/.exec(req.headers.range ?? '') ?? []).slice(1).map(Number);
      if (!to) net.opened++;
      if (net.mood === 'mute') return;
      if (!to) {
        if (net.mood === 'whole') return void res.writeHead(200, { 'content-length': packed.length, 'content-encoding': 'gzip' }).end(packed);
        // The rest of this one never comes, so that every page is asked for.
        res.writeHead(200, { 'content-length': long.length, 'accept-ranges': 'bytes', 'cache-control': 'no-store' });
        return void res.write(long.subarray(0, 1000));
      }
      if (net.mood === 'silent' && from! < end && to > begin) return void net.quiet++;
      res.writeHead(206, { 'content-length': to + 1 - from!, 'cache-control': 'no-store' });
      if (net.mood !== 'slow' || from! >= end || to <= begin) return void res.end(long.subarray(from, to + 1));
      let at = from!;
      net.slow.push((all) => (all ? res.end(long.subarray(at, to + 1)) : res.write(long.subarray(at, (at += 4000)))));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    await page.route('**/dist/**', (route) => route.fulfill({ contentType: route.request().url().endsWith('css') ? 'text/css' : 'text/javascript', body: readFileSync(`${pdf}../web${new URL(route.request().url()).pathname}`) }));
    await open(page, { options, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
    net.stop = () => (server.close(), server.closeAllConnections());
    await page.evaluate(async () => {
      const w = window as any;
      w.show((w.pdf = await w.openPdf('/file.pdf')), { spread: 'single' });
    });
    await expect(picture(page)).toBeVisible(SOON);
    return net;
  };
  const words = (page: Page) => page.locator('.ff-page:not([inert]) .ff-text');
  const button = (page: Page) => page.getByRole('button', { name: 'Try again' });
  const number = (page: Page) => page.locator('.ff-page:not([inert]) > .ff-number');
  const goTo = (page: Page, index: number) => page.evaluate((index) => (window as any).viewer.goTo(index, { animate: false }), index);
  const log = (page: Page) => page.evaluate(() => (window as any).log as [number, string][]);

  test('a page that cannot be asked for says so, and the button draws it', async ({ page }) => {
    const net = await serve(page);
    net.mood = 'down';
    await goTo(page, 2);
    await expect(button(page)).toBeVisible(SOON);
    await expect(number(page)).toHaveText('3');
    const errors = await log(page);
    expect(errors.length).toBeGreaterThan(0);
    // The next page may fail too, before anyone gets to it.
    expect(errors).toContainEqual([2, expect.stringMatching(/PdfError.* connection/)]);
    // Still down: the button comes back.
    await button(page).click();
    await expect.poll(async () => (await log(page)).length, SOON).toBeGreaterThan(errors.length);
    await expect(button(page)).toBeVisible(SOON);
    net.mood = 'fine';
    await button(page).click();
    await expect(picture(page)).toBeVisible(SOON);
    await expect(words(page)).toHaveText('Page 3', SOON);
    await expect(button(page)).toHaveCount(0);
    await expect(number(page)).toHaveCount(0);
    // The others go on, with the new file.
    await goTo(page, 5);
    await expect(words(page)).toHaveText('Page 6', SOON);
    await goTo(page, 0);
    await expect(words(page)).toHaveText('Page 1', SOON);
    // Only one file is open.
    await expect.poll(() => page.workers().filter((w) => w.url().includes('pdf.worker')).length).toBe(1);
    net.stop();
  });

  test('a page whose piece never comes gives up after the timeout, and the others can be read', async ({ page }) => {
    const net = await serve(page, '{ timeout: 5000 }');
    net.mood = 'silent';
    await goTo(page, 2);
    await expect(button(page)).toBeVisible(SOON);
    await expect.poll(() => log(page)).toContainEqual([2, expect.stringMatching(/PdfError.* connection/)]);
    await goTo(page, 0);
    await expect(picture(page)).toBeVisible(SOON);
    net.mood = 'fine';
    // Nobody presses the button: the reader gets there.
    await goTo(page, 2);
    await expect(words(page)).toHaveText('Page 3', SOON);
    await expect(picture(page)).toBeVisible(SOON);
    net.stop();
  });

  test('a slow piece is not given up while it keeps arriving', async ({ page }) => {
    await page.clock.install({ time: 0 });
    await page.addInitScript(() => {
      const w = window as any;
      w.heard = 0;
      w.Worker = class extends Worker {
        constructor(...args: ConstructorParameters<typeof Worker>) {
          super(...args);
          this.addEventListener('message', () => w.heard++);
        }
      };
    });
    const net = await serve(page, '{ timeout: 10000 }');
    // The next page too: nothing waits when the clock jumps.
    await expect(page.locator('.ff-text')).toHaveCount(2, SOON);
    await page.clock.pauseAt(600_000);
    net.mood = 'slow';
    await goTo(page, 2);
    await expect.poll(() => net.slow.length, SOON).toBeGreaterThan(0);
    const heard = () => page.evaluate(() => (window as any).heard as number);
    // Twice the timeout in all, and never more than a part of it without anything.
    for (let i = 0; i < 10; i++) {
      const before = await heard();
      for (const more of net.slow) more();
      await expect.poll(heard, SOON).toBeGreaterThan(before);
      await page.clock.runFor(2000);
    }
    await expect(button(page)).toHaveCount(0);
    net.mood = 'fine';
    await page.clock.resume();
    for (const more of net.slow) more(true);
    await expect(words(page)).toHaveText('Page 3', SOON);
    expect(await log(page)).toEqual([]);
    net.stop();
  });

  test('a web page in place of the file, when it opens again, does not spoil the next try', async ({ page }) => {
    const net = await serve(page);
    net.mood = 'portal';
    await goTo(page, 2);
    await expect(button(page)).toBeVisible(SOON);
    await button(page).click();
    await expect.poll(() => log(page), SOON).toContainEqual([2, expect.stringContaining('invalid-file')]);
    await expect(button(page)).toBeVisible(SOON);
    net.mood = 'fine';
    await button(page).click();
    await expect(words(page)).toHaveText('Page 3', SOON);
    await expect(picture(page)).toBeVisible(SOON);
    net.stop();
  });

  test('while it opens again and the server says nothing, the pages that are here can be read, and it can start over', async ({ page }) => {
    const net = await serve(page, '{ timeout: 0 }');
    net.mood = 'down';
    await goTo(page, 2);
    await expect(button(page)).toBeVisible(SOON);
    net.mood = 'mute';
    await button(page).click();
    await expect.poll(() => net.opened, SOON).toBeGreaterThan(1);
    await goTo(page, 0);
    await expect(picture(page)).toBeVisible(SOON);
    await expect(words(page)).toHaveText('Page 1', SOON);
    // Back on the page that failed, it opens again, also in silence.
    const { opened } = net;
    await goTo(page, 2);
    await expect.poll(() => net.opened, SOON).toBeGreaterThan(opened);
    net.mood = 'fine';
    await page.evaluate(() => void window.dispatchEvent(new Event('online')));
    await expect(words(page)).toHaveText('Page 3', SOON);
    await expect(picture(page)).toBeVisible(SOON);
    net.stop();
  });

  test('when the connection comes back, a page that waits is drawn, and nothing is reported', async ({ page }) => {
    const net = await serve(page, '{ timeout: 0 }');
    net.mood = 'silent';
    await goTo(page, 2);
    await expect.poll(() => net.quiet).toBeGreaterThan(0);
    await expect(number(page)).toBeVisible(SOON);
    net.mood = 'fine';
    await page.evaluate(() => void window.dispatchEvent(new Event('online')));
    await expect(words(page)).toHaveText('Page 3', SOON);
    await expect(picture(page)).toBeVisible(SOON);
    expect(await log(page)).toEqual([]);
    expect(net.opened).toBe(2);
    net.stop();
  });

  test('a file that came whole is not asked for again', async ({ page }) => {
    const net = await serve(page, '{}', 'whole');
    await page.evaluate(() => void window.dispatchEvent(new Event('online')));
    await goTo(page, 4);
    await expect(words(page)).toHaveText('Page 5', SOON);
    expect(net.opened).toBe(1);
    net.stop();
  });

  test('closed while it waits or while it opens again, nothing is left', async ({ page }) => {
    const net = await serve(page, '{ timeout: 0 }');
    net.mood = 'silent';
    await goTo(page, 2);
    await expect.poll(() => net.quiet).toBeGreaterThan(0);
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
      (window as any).viewer.destroy();
      return (window as any).pdf.close();
    });
    await expect.poll(() => page.workers().length).toBe(0);
    expect(await log(page)).toEqual([]);
    net.stop();
  });
});

test.describe('links', () => {
  const PHONE = { width: 390, height: 700 };
  /** The same as in viewer.spec.ts: time only passes with page.clock.runFor(). */
  const stopClock = async (page: Page) => {
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(60_000);
  };
  const show = async (page: Page, index = 0, { viewer = {}, options = '{}', viewport = PHONE }: { viewer?: object; options?: string; viewport?: typeof PHONE } = {}) => {
    await open(page, { options, viewport });
    await page.evaluate(async ([index, viewer]) => {
      const w = window as any;
      w.pdf = await w.openPdf('/fixture/links.pdf');
      w.show(w.pdf, { ...viewer, initialPageIndex: index });
    }, [index, viewer] as const);
  };
  const at = (page: Page) => page.evaluate(() => (window as any).viewer.pageIndex as number);
  const link = (page: Page, host: string) => page.locator(`a[href="https://${host}.test/"]`);
  /** Where a link is, in parts of the picture as it is seen. */
  const inPicture = (page: Page, host: string) =>
    link(page, host).evaluate((el) => {
      const img = el.closest('.ff-content')!.querySelector('img')!;
      const box = img.getBoundingClientRect();
      const ratio = img.naturalWidth / img.naturalHeight;
      const width = Math.min(box.width, box.height * ratio);
      const height = width / ratio;
      const r = el.getBoundingClientRect();
      const left = box.left + (box.width - width) / 2;
      const top = box.top + (box.height - height) / 2;
      return [(r.left - left) / width, (r.top - top) / height, r.width / width, r.height / height].map((v) => Math.round(v * 100) / 100 + 0);
    });

  for (const [name, by, chapter, target] of [
    ['the mouse', 'click', 'Chapter one', 2],
    // This one goes by its name in the file.
    ['the keyboard', 'Tab', 'Chapter two', 4],
  ] as const)
    test(`a link of the index turns to its page with ${name}`, async ({ page }) => {
      await show(page);
      const link = page.getByRole('button', { name: chapter });
      await expect(link).toBeVisible();
      await stopClock(page);
      if (by === 'click') await link.click();
      else {
        await page.locator('.foliflip').focus();
        for (let i = 0; i < 2; i++) await page.keyboard.press(by);
        await expect(link).toBeFocused();
        await page.keyboard.press('Enter');
      }
      await expect(page.locator('.ff-turning')).toHaveCount(1);
      await page.clock.runFor(1000);
      expect(await at(page)).toBe(target);
      // Its page is hidden now, and the focus is not lost.
      await expect(page.locator('.foliflip')).toBeFocused();
    });

  test('a web page opens in the same tab, as the ones of a book', async ({ page, context }) => {
    await context.route('https://shop.test/**', (route) => route.fulfill({ contentType: 'text/html', body: 'Shop' }));
    await show(page);
    await page.getByRole('link', { name: 'The shop' }).click();
    await expect(page).toHaveURL('https://shop.test/rice?a=1');
  });

  test('the app is told about the links that leave the book, and can stop them', async ({ page }) => {
    await show(page, 0, { options: '{ onLinkTap(e) { window.log.push([e.href, e.pageIndex]); e.preventDefault(); } }' });
    await page.getByRole('link', { name: 'The shop' }).click();
    await page.getByRole('link', { name: 'Write to us' }).press('Enter');
    await page.getByRole('button', { name: 'Chapter one' }).click();
    await expect.poll(() => at(page)).toBe(2);
    expect(await page.evaluate(() => (window as any).log)).toEqual([['https://shop.test/rice?a=1', 0], [expect.stringMatching(/^mailto:/), 0]]);
    expect(page.url()).toContain('/fixture/');
  });

  test('or in another tab, that cannot reach this one', async ({ page, context }) => {
    await context.route('https://shop.test/**', (route) => route.fulfill({ contentType: 'text/html', body: 'Shop' }));
    await show(page, 0, { options: "{ linkTarget: '_blank' }" });
    const [shop] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: 'The shop' }).click()]);
    await shop.waitForLoadState();
    expect(shop.url()).toBe('https://shop.test/rice?a=1');
    expect(await shop.evaluate(() => window.opener)).toBeNull();
    expect(await at(page)).toBe(0);
    // Mail and telephone have no tab to open.
    await expect(page.getByRole('link', { name: 'Write to us' })).not.toHaveAttribute('target');
  });

  test('a screen reader finds only the links that work', async ({ page }) => {
    await show(page);
    await expect(page.getByRole('group')).toMatchAriaSnapshot(`
      - group "Page 1 of 7":
        - /children: equal
        - paragraph
        - button "Chapter one"
        - button "Chapter two"
        - link "The shop"
        - link "Write to us"
        - link "tel:+511234567"
        - button "#4"`);
    const { violations } = await new AxeBuilder({ page }).include('#v').analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
  });

  for (const [name, index, host, place] of [
    ['wide', 1, 'wide', [0, 0, 0.5, 0.5]],
    ['turned', 2, 'turned', [0, 0, 0.1, 0.1]],
    ['cut', 3, 'cut', [0, 0.9, 0.1, 0.1]],
  ] as const)
    test(`stays in its place on a page that is ${name}, also enlarged`, async ({ page }) => {
      await show(page, index);
      await expect(link(page, host)).toBeVisible();
      expect(await inPicture(page, host)).toEqual(place);
      await page.evaluate(() => (window as any).viewer.update({ motion: 'reduced' }));
      await page.getByRole('button', { name: 'Zoom in' }).click();
      await expect(page.locator('.ff-page > div:not(.ff-content) > img')).toHaveCount(1);
      expect(await inPicture(page, host)).toEqual(place);
      // With the keyboard it comes into sight. The sharp picture is over the page, but not over the link.
      await page.locator('.foliflip').focus();
      await page.keyboard.press('Tab');
      await expect(link(page, host)).toBeFocused();
      expect(await link(page, host).evaluate((el) => {
        const r = el.getBoundingClientRect();
        const layer = document.querySelector<HTMLElement>('.ff-page > div:not(.ff-content)')!;
        layer.style.pointerEvents = 'auto';
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        layer.style.pointerEvents = 'none';
        return top === el;
      })).toBe(true);
    });

  for (const direction of ['ltr', 'rtl'] as const)
    test(`works in two pages, ${direction}`, async ({ page }) => {
      await show(page, 1, { viewer: { direction }, viewport: { width: 1200, height: 800 } });
      await expect(link(page, 'wide')).toBeVisible();
      await expect(link(page, 'turned')).toBeVisible();
      expect(await inPicture(page, 'wide')).toEqual([0, 0, 0.5, 0.5]);
      expect(await inPicture(page, 'turned')).toEqual([0, 0, 0.1, 0.1]);
      const [a, b] = [(await link(page, 'wide').boundingBox())!, (await link(page, 'turned').boundingBox())!];
      expect(a.x < b.x).toBe(direction === 'ltr');
      await page.evaluate(() => (window as any).viewer.goTo(4, { animate: false }));
      const back = page.getByRole('button', { name: '#1' });
      await expect(back).toBeVisible();
      await stopClock(page);
      await back.click();
      await page.clock.runFor(1000);
      expect(await at(page)).toBe(0);
    });

  test('a drag that begins on a link turns the page and does not open it', async ({ page, context }) => {
    await show(page, 4);
    await expect(link(page, 'edge')).toBeVisible();
    await stopClock(page);
    let opened = 0;
    context.on('page', () => opened++);
    const box = (await link(page, 'edge').boundingBox())!;
    const y = box.y + box.height / 2;
    const drag = async (from: number, to: number) => {
      await page.mouse.move(from, y);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) {
        await page.mouse.move(from + ((to - from) * i) / 8, y);
        await page.clock.runFor(16);
      }
    };
    await drag(box.x + box.width / 2, 40);
    await expect(page.locator('.ff-turning')).toHaveCount(1);
    await page.mouse.up();
    await page.clock.runFor(1000);
    expect(await at(page)).toBe(5);
    // A short one, that begins and ends on the same link, comes back.
    await page.evaluate(() => (window as any).viewer.goTo(4, { animate: false }));
    await expect(link(page, 'edge')).toBeVisible();
    await drag(box.x + box.width / 2 + 15, box.x + box.width / 2 - 15);
    await page.mouse.up();
    await page.clock.runFor(1000);
    expect([await at(page), opened]).toEqual([4, 0]);
    // The same with one that goes to a page.
    const jump = (await page.getByRole('button', { name: '#1' }).boundingBox())!;
    await drag(jump.x + jump.width / 2 + 15, jump.x + jump.width / 2 - 15);
    await page.mouse.up();
    await page.clock.runFor(1000);
    expect(await at(page)).toBe(4);
  });

  test('the ring of the focus does not cover a line of text, nor leaves the page', async ({ page }) => {
    const ring = async (name: string) => {
      const el = page.getByRole('link', { name }).or(page.getByRole('button', { name }));
      await expect(el).toBeVisible();
      await page.locator('.foliflip').focus();
      while (!(await el.evaluate((el) => el === document.activeElement))) await page.keyboard.press('Tab');
      return el.evaluate((el) => [getComputedStyle(el).outlineOffset, getComputedStyle(el).boxShadow.includes('inset'), getComputedStyle(el).boxShadow.includes('5px')]);
    };
    await show(page);
    expect(await ring('The shop')).toEqual(['0px', false, true]);
    await page.evaluate(() => (window as any).viewer.goTo(4, { animate: false }));
    expect(await ring('edge.test')).toEqual(['-3px', true, true]);
    // Short, but it touches the edges.
    await page.evaluate(() => (window as any).viewer.goTo(6, { animate: false }));
    expect(await ring('foot.test')).toEqual(['-3px', true, true]);
  });

  test('a link of two lines only takes its words', async ({ page, context }) => {
    await context.route(/https:\/\/(first|split)\.test/, (route) => route.fulfill({ contentType: 'text/html', body: 'Hi' }));
    await show(page, 6, { options: "{ linkTarget: '_blank' }" });
    await expect(link(page, 'first')).toBeVisible();
    const box = (await picture(page).boundingBox())!;
    const scale = Math.min(box.width / 600, box.height / 840);
    /** A point of the file, seen from its top left corner. */
    const point = (x: number, y: number) => [box.x + (box.width - 600 * scale) / 2 + x * scale, box.y + (box.height - 840 * scale) / 2 + y * scale] as const;
    const click = async (x: number, y: number) => {
      const [tab] = await Promise.all([context.waitForEvent('page'), page.mouse.click(...point(x, y))]);
      await tab.waitForURL(/test/);
      const url = tab.url();
      await tab.close();
      return url;
    };
    expect(await click(100, 132)).toBe('https://first.test/');
    expect(await click(300, 132)).toBe('https://split.test/');
    expect(await click(110, 168)).toBe('https://split.test/');
    // The words of others, in the same lines.
    const under = ([x, y]: readonly [number, number]) => page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)!.closest('a,button'), [x, y] as const);
    expect(await Promise.all([under(point(170, 132)), under(point(300, 168)), under(point(300, 288)), under(point(100, 252))])).toEqual([false, false, false, false]);
    // One link for the keyboard and for screen readers, with the ring around all of it.
    const names = ['https://first.test/', 'https://split.test/', '#1', 'https://line.test/', 'https://foot.test/'];
    await expect(page.getByRole('group').getByRole('link').or(page.getByRole('group').getByRole('button'))).toHaveCount(names.length);
    await page.locator('.foliflip').focus();
    for (const name of names) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => document.activeElement!.getAttribute('aria-label'))).toBe(name);
    }
    expect((await page.getByRole('link', { name: 'split.test' }).boundingBox())!.height).toBeCloseTo(60 * scale, 0);
    const { violations } = await new AxeBuilder({ page }).include('#v').analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    // Its second line also turns to the page.
    await page.mouse.click(...point(110, 288));
    await expect.poll(() => at(page)).toBe(0);
  });

  test('can be turned off', async ({ page }) => {
    await show(page, 0, { options: '{ links: false }' });
    await expect(page.locator('.ff-page:not([inert]) .ff-text')).toHaveCount(1);
    await expect(page.locator('.ff-hotspot')).toHaveCount(0);
  });
});

test.describe('hard files', () => {
  const A4 = { width: 600, height: 840 };
  const three = pagesPdf([A4, A4, A4]);
  /** Opens a file and shows it, and gives its number of pages or the reason. */
  const show = (page: Page, name: string, more = {}): Promise<any> =>
    page.evaluate(async ([name, more]) => {
      const w = window as any;
      try {
        const pdf = await w.openPdf(`/fixture/${name}`, more);
        w.show(pdf, { spread: 'single' });
        return pdf.pageCount as number;
      } catch (e: any) {
        return [e.name, e.reason];
      }
    }, [name, more] as const);
  const words = (page: Page) => page.locator('.ff-page:not([inert]) .ff-text');
  const log = (page: Page) => page.evaluate(() => (window as any).log);

  test('with a password: asks for it, says when it is wrong, and opens', async ({ page }) => {
    await open(page, { files: { 'locked.pdf': lockedPdf() } });
    expect(await show(page, 'locked.pdf')).toEqual(['PdfError', 'password-needed']);
    expect(await show(page, 'locked.pdf', { password: 'beans' })).toEqual(['PdfError', 'password-wrong']);
    expect(await show(page, 'locked.pdf', { password: 'rice' })).toBe(1);
    await expect(words(page)).toHaveText('Secret');
  });

  for (const [name, body] of [['empty', ''], ['cut in half', three.slice(0, three.length / 2)], ['a web page', '<!doctype html><p>Not found</p>'], ['without pages', emptyPdf()], ['with its first page lost', three.replace('4 0 R', '99 0 R')]] as const)
    test(`${name}: says that it is not valid`, async ({ page }) => {
      await open(page, { files: { 'bad.pdf': body } });
      expect(await show(page, 'bad.pdf')).toEqual(['PdfError', 'invalid-file']);
    });

  test('with a page lost, the ones before it can be read', async ({ page }) => {
    await open(page, { files: { 'lost.pdf': three.replace('6 0 R', '99 0 R') } });
    // PDF.js counts until the one that it does not find.
    expect(await show(page, 'lost.pdf')).toBe(2);
    await expect(words(page)).toHaveText('Page 1');
    await expect.poll(() => log(page)).toEqual([[1, expect.any(String)]]);
  });

  test('without its table of contents at the end, it is repaired', async ({ page }) => {
    await open(page, { files: { 'moved.pdf': three.replace(/startxref\n\d+/, 'startxref\n7') } });
    expect(await show(page, 'moved.pdf')).toBe(3);
    await expect(words(page)).toHaveText('Page 1');
  });

  test('pages of many sizes keep their proportions, also enlarged', async ({ page }) => {
    const sizes = [[600, 840], [840, 600], [300, 1500], [2400, 3400], [200, 200]] as const;
    await open(page, { files: { 'sizes.pdf': pagesPdf(sizes.map(([width, height]) => ({ width, height }))) } });
    expect(await show(page, 'sizes.pdf', {})).toBe(5);
    await page.evaluate(() => (window as any).viewer.update({ motion: 'reduced' }));
    const ratio = (img: Element) => (img as HTMLImageElement).naturalWidth / (img as HTMLImageElement).naturalHeight;
    for (const [i, [width, height]] of sizes.entries()) {
      await page.evaluate((i) => (window as any).viewer.goTo(i, { animate: false }), i);
      await expect(words(page)).toHaveText(`Page ${i + 1}`);
      expect(await picture(page).evaluate(ratio)).toBeCloseTo(width / height, 1);
      await expect(picture(page)).toHaveCSS('object-fit', 'contain');
      await page.getByRole('button', { name: 'Zoom in' }).click();
      const sharp = page.locator('.ff-page > div:not(.ff-content) > img');
      await expect(sharp).toHaveCount(1);
      expect(await sharp.evaluate(ratio)).toBeCloseTo(width / height, 1);
      await page.getByRole('button', { name: 'Zoom out' }).click();
      await expect(sharp).toHaveCount(0);
    }
    expect(await log(page)).toEqual([]);
  });

  test('300 pages with an index of 300 links: all work, and only near pages are drawn', async ({ page }) => {
    await open(page, { files: { 'long.pdf': longPdf(300) } });
    expect(await show(page, 'long.pdf')).toBe(300);
    await expect(page.locator('.ff-hotspot')).toHaveCount(300);
    await page.getByRole('button', { name: 'Item 237', exact: true }).click();
    await expect(page.locator('.ff-status')).toHaveText('Page 237 of 300');
    await expect(words(page)).toHaveText('Page 237');
    await expect(page.locator('.ff-hotspot')).toHaveCount(0);
    await expect(page.locator('.ff-content > img')).toHaveCount(3);
    expect(await log(page)).toEqual([]);
  });
});
