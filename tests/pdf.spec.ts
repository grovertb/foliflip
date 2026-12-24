import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const pdf = fileURLToPath(new URL('../packages/pdf/', import.meta.url));
const types: Record<string, string> = { mjs: 'text/javascript', js: 'text/javascript', wasm: 'application/wasm', pdf: 'application/pdf' };

/** sample.pdf: six pages. The second one is wide and the third one has a JPEG 2000 photo with red and blue squares. */
async function open(page: Page, { options = '{}', viewport = { width: 390, height: 700 } } = {}) {
  await page.setViewportSize(viewport);
  await page.route('**/fixture/**', (route) => {
    const path = new URL(route.request().url()).pathname.slice('/fixture/'.length);
    if (!path)
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><link rel="stylesheet" href="/dist/style.css"><style>body{margin:0}#v{height:100vh}</style><div id="v"></div>' });
    const file = path.startsWith('pdfjs/') ? `node_modules/pdfjs-dist/${path.slice(6)}` : path === 'pdf.js' ? 'dist-test/pdf.min.js' : `test/${path}`;
    try {
      return route.fulfill({ contentType: types[path.split('.').pop()!] ?? 'application/octet-stream', body: readFileSync(pdf + file) });
    } catch {
      return route.fulfill({ status: 404 });
    }
  });
  await page.goto('/fixture/');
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
    w.show = (pdf: any) => (w.viewer = createFlipBook(document.getElementById('v')!, { ...pdf.source, plugins: [zoom()], onError: (e: any) => w.log.push([e.pageIndex, String(e.error)]) }));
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
    const name = (p: Promise<unknown>) => p.then(() => 'opened', (e) => e.name);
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
  expect(result).toEqual(['InvalidPDFException', 'ResponseException', 'AbortError', 'AbortError', 'opened', true]);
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
  expect(await page.evaluate(() => (window as any).openPdf('/fixture/sample.pdf').catch((e: Error) => e.message))).toContain('too old');
});
