import { expect, test, type Page } from '@playwright/test';

const WIDE = { width: 1200, height: 800 };
const PHONE = { width: 390, height: 780 };
const widths = [320, 1080, 1600];

/** A book of plain images, 1000 x 1400 except where said. */
const makeBook = (count: number, pages: Record<number, object> = {}) => ({
  format: 1,
  title: 'Catalogue',
  lang: 'es-PE',
  pages: Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    width: 1000,
    height: 1400,
    alt: `Picture ${i + 1}`,
    images: [...widths.map((width) => ({ width, src: `img/${i + 1}-${width}.svg` })), { width: 2160, src: `img/${i + 1}-2160.svg`, use: 'zoom' }],
    ...pages[i],
  })),
});
const spots = [
  { id: 'data', x: 0.1, y: 0.1, w: 0.3, h: 0.1, label: 'Add rice', data: { sku: 'A1' } },
  { id: 'web', x: 0.1, y: 0.3, w: 0.3, h: 0.1, label: 'Rice in the shop', href: 'shop/rice?x=1', data: { sku: 'A1' } },
  { id: 'jump', x: 0.1, y: 0.5, w: 0.3, h: 0.1, label: 'Go to page 5', href: '#p5' },
  { id: 'corner', x: 0.7, y: 0.8, w: 0.3, h: 0.2, label: 'In the corner', data: {} },
];

/** Serves a page with the book, without touching the example. `delay` holds the big images. */
async function open(page: Page, book: object, { viewport = WIDE, options = '{}', plugins = 'hotspots()', hold = false } = {}) {
  const requested: string[] = [];
  let free = () => {};
  const held = new Promise<void>((done) => (free = done));
  await page.route('**/fixture/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const image = /img\/(\d+)-(\d+)\.svg/.exec(path);
    if (!image)
      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><base href="/fixture/"><link rel="stylesheet" href="/dist/style.css"><style>body{margin:0}#v{height:100vh}</style><div id="v"></div>`,
      });
    requested.push(`${image[1]}-${image[2]}`);
    if (hold && image[2] !== '320') await held;
    await route
      .fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="${image[2]}" height="${Number(image[2]) * 1.4}"><rect width="100%" height="100%" fill="#cde"/></svg>` })
      .catch(() => {});
  });
  await page.setViewportSize(viewport);
  await page.goto('/fixture/');
  await page.evaluate(
    async ([book, options, plugins]) => {
      const { createFlipBook } = await import('/dist/foliflip.min.js' as string);
      const { hotspots } = await import('/dist/hotspots.js' as string);
      (window as any).create = createFlipBook;
      const log: any[] = ((window as any).log = []);
      const build = new Function('hotspots', 'log', `return { ...(${options}), plugins: [${plugins}] }`)(hotspots, log);
      (window as any).viewer = createFlipBook(document.getElementById('v')!, {
        book,
        onHotspotTap: (e: any) => log.push(['tap', e.hotspot.id, e.pageIndex, e.href, e.hotspot.data]),
        onTurnEnd: () => log.push(['end']),
        onError: (e: any) => log.push(['error', e.pageIndex, String(e.error.message)]),
        ...build,
      });
    },
    [book, options, plugins] as const,
  );
  return { requested, free };
}
const log = (page: Page) => page.evaluate(() => (window as any).log as any[][]);
const index = (page: Page) => page.evaluate(() => (window as any).viewer.pageIndex as number);

test('opens a book, with its title, language and texts', async ({ page }) => {
  await open(page, makeBook(4, { 0: { text: 'Rice <b>S/ 4</b>' } }));
  await expect(page.getByRole('region', { name: 'Catalogue' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Picture 1' })).toBeVisible();
  await expect(page.locator('.ff-text')).toHaveText('Rice <b>S/ 4</b>');
  expect(await page.locator('.ff-content').first().getAttribute('lang')).toBe('es-PE');
  const box = (await page.locator('.ff-page').first().boundingBox())!;
  expect(box.width / box.height).toBeCloseTo(1000 / 1400, 2);
});

test('a bad book says where it fails, and leaves nothing behind', async ({ page }) => {
  await expect(open(page, makeBook(3, { 1: { height: 0 } }))).rejects.toThrow(/pages\[1\]\.height/);
  await expect(page.locator('.foliflip')).toHaveCount(0);
});

test('300 pages mount 6 at most, and release the images that leave', async ({ page }) => {
  const { requested } = await open(page, makeBook(300));
  for (const i of [150, 151, 299, 0, 77]) {
    await page.evaluate((i) => (window as any).viewer.goTo(i, { animate: false }), i);
    expect(await page.locator('.ff-page:not(.ff-paper)').count()).toBeLessThanOrEqual(6);
  }
  await expect(page.locator('.ff-loading')).toHaveCount(0);
  expect(requested.length).toBeLessThan(80);
  expect(requested.filter((r) => r.endsWith('2160'))).toEqual([]);
});

test('shows the small image until the good one arrives', async ({ page }) => {
  const { free } = await open(page, makeBook(1), { hold: true });
  const images = page.locator('.ff-box img');
  await expect(images).toHaveCount(2);
  await expect.poll(() => images.first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  expect(await images.last().evaluate((i) => getComputedStyle(i).opacity)).toBe('0');
  free();
  await expect(images.first()).toBeHidden();
  expect(await images.last().evaluate((i) => getComputedStyle(i).opacity)).toBe('1');
});

test.describe('sharp phone', () => {
  test.use({ deviceScaleFactor: 3 });
  test('asks for 1080 and not for 1600', async ({ page }) => {
    const { requested } = await open(page, makeBook(1), { viewport: PHONE });
    await expect(page.locator('.ff-loading')).toHaveCount(0);
    expect(requested).toContain('1-1080');
    expect(requested).not.toContain('1-1600');
  });
});

test('an image that fails is reported once, and the small one stays', async ({ page }) => {
  await page.route('**/img/1-*.svg', (route) => (route.request().url().includes('-320') ? route.fallback() : route.abort()));
  const book = makeBook(1);
  await open(page, book);
  // The route above was registered first, so it is asked last: abort by hand.
  await page.evaluate((b) => {
    b.pages[0]!.images = [{ width: 320, src: 'img/1-320.svg' }, { width: 1080, src: '/missing.webp' }] as any;
    (window as any).log.length = 0;
    (window as any).viewer.update({ book: b });
  }, book);
  await expect.poll(() => log(page)).toHaveLength(1);
  expect((await log(page))[0]!.slice(0, 2)).toEqual(['error', 0]);
  await expect(page.locator('.ff-box img').first()).toBeVisible();
});

test('a page with other proportions is centered and its hotspots follow it', async ({ page }) => {
  await open(page, makeBook(1, { 0: {} , }), {});
  await page.evaluate((book) => (window as any).viewer.update({ book }), {
    ...makeBook(2),
    pages: [makeBook(1).pages[0], { ...makeBook(1).pages[0], id: 'wide', width: 1400, height: 1000, hotspots: [{ id: 'all', x: 0, y: 0, w: 1, h: 1, label: 'All', data: {} }] }],
  });
  await page.evaluate(() => (window as any).viewer.goTo(1, { animate: false }));
  const sheet = (await page.locator('.ff-page', { has: page.getByRole('button', { name: 'All' }) }).boundingBox())!;
  const spot = (await page.getByRole('button', { name: 'All' }).boundingBox())!;
  expect(spot.width).toBeCloseTo(sheet.width, 0);
  expect(spot.width / spot.height).toBeCloseTo(1.4, 1);
  expect(spot.y + spot.height / 2).toBeCloseTo(sheet.y + sheet.height / 2, 0);
});

test.describe('hotspots', () => {
  const book = makeBook(8, { 0: { hotspots: spots }, 1: { hotspots: spots } });

  test('a button tells the app on the first tap', async ({ page }) => {
    await open(page, book, { viewport: PHONE });
    await page.getByRole('button', { name: 'Add rice' }).click();
    expect(await log(page)).toEqual([['tap', 'data', 0, null, { sku: 'A1' }]]);
    expect(await index(page)).toBe(0);
  });

  test('a link gets its complete address, and the app can stop it', async ({ page }) => {
    await open(page, book, { options: '{ onHotspotTap: (e) => { log.push(e.href); e.preventDefault(); } }' });
    await page.getByRole('link', { name: 'Rice in the shop' }).click();
    const base = new URL(page.url()).origin;
    expect(await log(page)).toEqual([`${base}/fixture/shop/rice?x=1`]);
    expect(page.url()).toBe(`${base}/fixture/`);
  });

  test('a link opens, relative to baseUrl', async ({ page }) => {
    await open(page, book, { options: '{ baseUrl: "/fixture/2026/book.json" }' });
    await page.getByRole('link', { name: 'Rice in the shop' }).click();
    await page.waitForURL('**/fixture/2026/shop/rice?x=1');
  });

  test('#id turns to that page', async ({ page }) => {
    await open(page, book, { viewport: PHONE });
    await page.getByRole('button', { name: 'Go to page 5' }).click();
    await expect.poll(() => index(page)).toBe(4);
  });

  test('dragging from a hotspot turns the page and does not press it', async ({ page }) => {
    await open(page, book, { viewport: PHONE });
    const box = (await page.getByRole('button', { name: 'In the corner' }).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(60, box.y, { steps: 10 });
    await page.mouse.up();
    await expect.poll(() => log(page)).toContainEqual(['end']);
    expect((await log(page)).filter((l) => l[0] === 'tap')).toEqual([]);
    expect(await index(page)).toBe(1);
  });

  test('only the visible page can be reached with the keyboard', async ({ page }) => {
    await open(page, book, { viewport: PHONE });
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    expect((await log(page))[0]!.slice(0, 3)).toEqual(['tap', 'data', 0]);
    await expect(page.getByRole('button', { name: 'Add rice' })).toHaveCount(1);
  });
});

test('direction and cover come from the book, and the app can replace them', async ({ page }) => {
  await open(page, { ...makeBook(6), direction: 'rtl', cover: false });
  const visible = () => page.evaluate(() => (window as any).viewer.visiblePages);
  expect(await visible()).toEqual([0, 1]);
  await page.locator('.foliflip').press('ArrowLeft');
  await expect.poll(visible).toEqual([2, 3]);
  await page.evaluate(() => (window as any).viewer.update({ cover: true, direction: 'ltr' }));
  expect(await visible()).toEqual([1, 2]);
});

test('changing the book keeps the page; changing other options does not reload images', async ({ page }) => {
  const { requested } = await open(page, makeBook(6));
  await page.evaluate(() => (window as any).viewer.goTo(3, { animate: false }));
  await expect(page.locator('.ff-loading')).toHaveCount(0);
  const before = requested.length;
  await page.evaluate(() => (window as any).viewer.update({ tapToTurn: true, labels: { next: 'Siguiente' } }));
  await expect(page.getByRole('button', { name: 'Siguiente' })).toBeVisible();
  expect(requested.length).toBe(before);
  await page.evaluate((book) => (window as any).viewer.update({ book }), makeBook(5, { 3: { alt: 'New picture' } }));
  await expect(page.getByRole('img', { name: 'New picture' })).toBeVisible();
  expect(await index(page)).toBe(3);
  // A bad book changes nothing.
  await expect(page.evaluate(() => (window as any).viewer.update({ book: { format: 9 } }))).rejects.toThrow(/newer version/);
  await expect(page.getByRole('img', { name: 'New picture' })).toBeVisible();
});

test.describe('tint of a hotspot', () => {
  const tint = async (page: Page) => {
    await open(page, makeBook(8, { 0: { hotspots: spots } }), { viewport: PHONE });
    const spot = page.getByRole('button', { name: 'Add rice' });
    return { spot, color: () => spot.evaluate((el) => getComputedStyle(el).backgroundColor) };
  };
  test('the mouse puts it and takes it away', async ({ page }) => {
    const { spot, color } = await tint(page);
    await spot.hover();
    expect(await color()).not.toBe('rgba(0, 0, 0, 0)');
    await page.mouse.move(1, 1);
    await expect.poll(color).toBe('rgba(0, 0, 0, 0)');
  });
  test.describe('with a finger', () => {
    test.use({ hasTouch: true });
    test('it does not stay', async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'In the others, the tap of a test also moves the mouse there');
      const { spot, color } = await tint(page);
      await spot.tap();
      expect(await log(page)).toHaveLength(1);
      expect(await color()).toBe('rgba(0, 0, 0, 0)');
    });
  });
});

test.describe('awkward moments', () => {
  const big = '.ff-box img:last-of-type';
  const opacity = (page: Page) => page.locator(big).evaluate((i) => getComputedStyle(i).opacity);

  test('a bigger image that fails leaves the small one, and says so', async ({ page }) => {
    await open(page, makeBook(1), { viewport: PHONE });
    await expect(page.locator('.ff-loading')).toHaveCount(0);
    await page.route('**/img/1-1600.svg', (route) => route.abort());
    await page.setViewportSize({ width: 1700, height: 2300 });
    await expect.poll(() => log(page)).toHaveLength(1);
    expect((await log(page))[0]!.slice(0, 2)).toEqual(['error', 0]);
    expect(await opacity(page)).toBe('0');
    await expect(page.locator('.ff-box img').first()).toBeVisible();
  });

  test('after a failure, the next size that loads is shown', async ({ page }) => {
    const book = makeBook(1);
    (book.pages[0]!.images as any[])[1].src = '/missing.svg';
    await open(page, book, { viewport: PHONE });
    await expect.poll(() => log(page)).toHaveLength(1);
    expect(await opacity(page)).toBe('0');
    await page.setViewportSize({ width: 1700, height: 2300 });
    await expect.poll(() => opacity(page)).toBe('1');
    await expect(page.locator('.ff-box img').first()).toBeHidden();
  });

  test('the density is read again when the size changes', async ({ page }) => {
    await open(page, makeBook(1), { viewport: PHONE });
    await page.evaluate(() => Object.defineProperty(window, 'devicePixelRatio', { value: 3, configurable: true }));
    await page.setViewportSize({ width: 400, height: 800 });
    // Both in one reading: the page is still changing its size.
    const wrong = () => page.evaluate((big) => parseFloat(document.querySelector(big)!.getAttribute('sizes')!) - Math.ceil((document.querySelector<HTMLElement>('.ff-page')!.offsetWidth * 2.4) / 3), big);
    await expect.poll(wrong).toBe(0);
  });

  test('opens in a document without an address', async ({ page }) => {
    await open(page, makeBook(1));
    await page.evaluate((book) => {
      const frame = document.body.appendChild(document.createElement('iframe'));
      frame.style.cssText = 'width:400px;height:600px';
      const doc = frame.contentDocument!;
      Object.defineProperty(doc, 'baseURI', { value: 'about:blank' });
      doc.body.innerHTML = '<div style="height:500px"></div><style>.foliflip,.ff-stage{height:100%}</style>';
      book.pages[0]!.images = [{ width: 320, src: 'https://cdn.test/a.webp' }] as any;
      (window as any).create(doc.body.firstElementChild, { book, onError() {} });
    }, makeBook(1));
    // WebKit may give the frame its size a little later, and the pages wait for it.
    const src = () => page.evaluate(() => document.querySelector('iframe')!.contentDocument!.querySelector('.ff-box img')?.getAttribute('srcset'));
    await expect.poll(src).toBe('https://cdn.test/a.webp 320w');
  });

  test('an update from onTurnEnd is newer than the one that landed the sheet', async ({ page }) => {
    await open(page, makeBook(6), { viewport: PHONE });
    await page.evaluate(([b, c]) => {
      const { viewer } = window as any;
      let once = true;
      viewer.update({
        onTurnEnd() {
          if (once) viewer.update({ book: c });
          once = false;
        },
      });
      viewer.next();
      viewer.update({ book: b });
    }, [makeBook(6, { 1: { alt: 'B' } }), makeBook(6, { 1: { alt: 'C' } })] as const);
    await expect(page.getByRole('img', { name: 'C', exact: true })).toBeVisible();
  });

  test('#id is forgotten if the app changes the book on that tap', async ({ page }) => {
    await open(page, makeBook(8, { 0: { hotspots: spots } }), { viewport: PHONE });
    await page.evaluate((other) => {
      const { viewer } = window as any;
      viewer.update({ onHotspotTap: () => viewer.update({ book: other }) });
    }, makeBook(8, { 0: { alt: 'Other' } }));
    await page.getByRole('button', { name: 'Go to page 5' }).click();
    await expect(page.getByRole('img', { name: 'Other' })).toBeVisible();
    await page.waitForTimeout(300);
    expect(await index(page)).toBe(0);
  });

  test('the focus ring fits inside a hotspot that covers the page', async ({ page }) => {
    await open(page, makeBook(1, { 0: { hotspots: [{ id: 'all', x: 0, y: 0, w: 1, h: 1, label: 'All', data: {} }] } }));
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const ring = await page.getByRole('button', { name: 'All' }).evaluate((el) => [document.activeElement === el, getComputedStyle(el).outlineWidth, getComputedStyle(el).outlineOffset]);
    expect(ring).toEqual([true, '3px', '-3px']);
  });

  /** Turns a page and, in the air, updates the viewer; `inside` runs once in onTurnEnd. */
  const collide = (page: Page, patch: object, inside: string) =>
    page.evaluate(([patch, inside]) => {
      const { viewer, log } = window as any;
      let once = true;
      viewer.update({
        onPageChange: (e: any) => log.push(['page', e.pageIndex, e.visiblePages]),
        onTurnEnd() {
          if (once) (once = false), new Function('viewer', inside)(viewer);
        },
      });
      viewer.next();
      try {
        viewer.update(patch);
      } catch (e: any) {
        log.push(['thrown', e.message]);
      }
    }, [patch, inside] as const);

  test('if the app fails while a book changes, the next update finishes the change', async ({ page }) => {
    await open(page, makeBook(6), { viewport: PHONE });
    await collide(page, { book: makeBook(5, { 1: { alt: 'B' } }) }, 'throw new Error("mine")');
    expect(await log(page)).toEqual([['thrown', 'mine']]);
    await page.evaluate(() => (window as any).viewer.update({ motion: 'full' }));
    await expect(page.getByRole('img', { name: 'B', exact: true })).toBeVisible();
  });

  test('a small update from onTurnEnd never announces pages that do not exist', async ({ page }) => {
    await open(page, makeBook(10), { viewport: PHONE, options: '{ initialPageIndex: 7 }' });
    await collide(page, { book: makeBook(3) }, 'viewer.update({ motion: "full" })');
    expect((await log(page)).filter((l) => l[0] === 'page')).toEqual([['page', 2, [2]]]);
  });

  test('goTo from onTurnEnd survives an update that changes the size', async ({ page }) => {
    await open(page, makeBook(10), { viewport: PHONE });
    await collide(page, { spread: 'double' }, 'viewer.goTo(5)');
    await expect.poll(() => index(page)).toBe(5);
  });
});
