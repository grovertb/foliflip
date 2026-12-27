import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { emptyPdf, lockedPdf, longPdf, pagesPdf } from '../packages/pdf/test/hard-pdf.ts';
import { linksPdf } from '../packages/pdf/test/links-pdf.ts';

const pdf = fileURLToPath(new URL('../packages/pdf/', import.meta.url));
const types: Record<string, string> = { mjs: 'text/javascript', js: 'text/javascript', wasm: 'application/wasm', pdf: 'application/pdf' };

/** sample.pdf: six pages. The second one is wide and the third one has a JPEG 2000 photo with red and blue squares. */
async function open(page: Page, { options = '{}', viewport = { width: 390, height: 700 }, files = {} as Record<string, string> } = {}) {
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

  test('a web page opens in another tab, that cannot reach this one', async ({ page, context }) => {
    await context.route('https://shop.test/**', (route) => route.fulfill({ contentType: 'text/html', body: 'Shop' }));
    await show(page);
    const [shop] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: 'The shop' }).click()]);
    await shop.waitForLoadState();
    expect(shop.url()).toBe('https://shop.test/rice?a=1');
    expect(await shop.evaluate(() => window.opener)).toBeNull();
    expect(await at(page)).toBe(0);
    // Mail and telephone have no tab to open.
    await expect(page.getByRole('link', { name: 'Write to us' })).toHaveAttribute('target', '');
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
    await show(page, 6);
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
  /** Opens a file and shows it, and gives its number of pages or the reason: name, code and message. */
  const show = (page: Page, name: string, more = {}): Promise<any> =>
    page.evaluate(async ([name, more]) => {
      const w = window as any;
      try {
        const pdf = await w.openPdf(`/fixture/${name}`, more);
        w.show(pdf, { spread: 'single' });
        return pdf.pageCount as number;
      } catch (e: any) {
        return [e.name, e.code ?? e.status, e.message];
      }
    }, [name, more] as const);
  const words = (page: Page) => page.locator('.ff-page:not([inert]) .ff-text');
  const log = (page: Page) => page.evaluate(() => (window as any).log);

  test('with a password: asks for it, says when it is wrong, and opens', async ({ page }) => {
    await open(page, { files: { 'locked.pdf': lockedPdf('rice') } });
    expect((await show(page, 'locked.pdf')).slice(0, 2)).toEqual(['PasswordException', 1]);
    expect((await show(page, 'locked.pdf', { password: 'beans' })).slice(0, 2)).toEqual(['PasswordException', 2]);
    expect(await show(page, 'locked.pdf', { password: 'rice' })).toBe(1);
    await expect(words(page)).toHaveText('Secret');
  });

  for (const [name, body] of [['empty', ''], ['cut in half', three.slice(0, three.length / 2)], ['a web page', '<!doctype html><p>Not found</p>'], ['without pages', emptyPdf()], ['with its first page lost', three.replace('4 0 R', '99 0 R')]] as const)
    test(`${name}: says that it is not valid`, async ({ page }) => {
      await open(page, { files: { 'bad.pdf': body } });
      const [error, , message] = await show(page, 'bad.pdf');
      expect(error).toBe('InvalidPDFException');
      expect(message).toMatch(/PDF/);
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
