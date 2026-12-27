import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';

const PHONE = { width: 390, height: 780 };
const WIDE = { width: 1200, height: 800 };

/** Six pages with a small image, a good one and one for the zoom. */
const makeBook = (base = 'img/') => ({
  format: 1,
  title: 'Catalogue',
  pages: Array.from({ length: 6 }, (_, i) => ({
    id: `p${i + 1}`,
    width: 1000,
    height: 1400,
    alt: `Picture ${i + 1}`,
    images: [{ width: 320, src: `${base}${i + 1}-320.svg` }, { width: 1080, src: `${base}${i + 1}-1080.svg` }, { width: 2160, src: `${base}${i + 1}-2160.svg`, use: 'zoom' }],
    hotspots: [{ id: 'shop', x: 0.1, y: 0.1, w: 0.3, h: 0.1, label: `Add ${i + 1}`, data: {} }],
  })),
});
const svg = (width: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width * 1.4}"><rect width="100%" height="100%" fill="#cde"/></svg>`;

/** `down` has the images that fail, by their name, and `asked` the ones that were asked for. */
async function open(page: Page, { down = [] as string[], hold = false, viewport = PHONE, options = '{}', book = makeBook() as object } = {}) {
  const net = { down: new Set(down), asked: [] as string[], free: () => {} };
  const held = new Promise<void>((done) => (net.free = done));
  await page.route('**/fixture/**', async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop()!;
    if (!name) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><link rel="stylesheet" href="/dist/style.css"><style>body{margin:0}#v{height:100vh}</style><div id="v"></div>' });
    net.asked.push(name.replace('.svg', ''));
    if (hold) await held;
    const answer = net.down.has(name.replace('.svg', '')) ? route.abort() : route.fulfill({ contentType: 'image/svg+xml', body: svg(1000) });
    await answer.catch(() => {});
  });
  await page.setViewportSize(viewport);
  await page.goto('/fixture/');
  await show(page, book, options);
  return net;
}
const show = (page: Page, book: object, options = '{}') =>
  page.evaluate(
    async ([book, options]) => {
      const { createFlipBook } = await import('/dist/foliflip.min.js' as string);
      const { hotspots } = await import('/dist/hotspots.min.js' as string);
      const { zoom } = await import('/dist/zoom.min.js' as string);
      const w = window as any;
      w.log = [];
      w.viewer = createFlipBook(document.getElementById('v')!, {
        book,
        plugins: [zoom(), hotspots()],
        onError: (e: any) => w.log.push(['error', e.pageIndex]),
        onHotspotTap: (e: any) => w.log.push(['tap', e.pageIndex]),
        onTurnEnd: (e: any) => w.log.push(['end', e.pageIndex]),
        ...new Function(`return ${options}`)(),
      });
    },
    [book, options] as const,
  );
const log = (page: Page) => page.evaluate(() => (window as any).log as unknown[][]);
const goTo = (page: Page, index: number) => page.evaluate((index) => (window as any).viewer.goTo(index, { animate: false }), index);
const online = (page: Page) => page.evaluate(() => void window.dispatchEvent(new Event('online')));
/** Only the ones of the pages that can be read. */
const button = (page: Page, name = 'Try again') => page.getByRole('button', { name, exact: true });
const number = (page: Page) => page.locator('.ff-page:not([inert]) > .ff-number');
const waiting = (page: Page) => page.locator('.ff-page:not([inert]) .ff-loading');

test('the number shows until any image arrives, and late, so that it does not blink', async ({ page }) => {
  const net = await open(page, { hold: true });
  await expect(number(page)).toHaveText('1');
  // Late by its style: a quick image takes it away before.
  for (const [name, value] of [['name', 'ff-late'], ['delay', '0.4s'], ['fill-mode', 'backwards']] as const) await expect(number(page)).toHaveCSS(`animation-${name}`, value);
  await expect(number(page)).toHaveAttribute('aria-hidden', 'true');
  await expect(button(page)).toHaveCount(0);
  net.down.add('1-1080');
  net.free();
  // The small one is here.
  await expect(number(page)).toHaveCount(0);
  await expect(button(page)).toBeVisible();
});

test('the button asks again for all the images that failed, and only for them', async ({ page }) => {
  const net = await open(page, { down: ['1-320', '1-1080'] });
  await expect(button(page)).toBeVisible();
  await expect(number(page)).toHaveText('1');
  await expect.poll(() => log(page)).toEqual([['error', 0]]);
  // Nor the picture of a broken image.
  await expect.poll(() => page.locator('.ff-page:not([inert]) .ff-box > img').evaluateAll((all) => all.map((img) => getComputedStyle(img).opacity))).toEqual(['0', '0']);
  // Still failing: it says so, and does not insist alone.
  net.asked.length = 0;
  await button(page).click();
  await expect.poll(() => log(page)).toEqual([['error', 0], ['error', 0]]);
  await expect(button(page)).toBeVisible();
  net.down.clear();
  net.asked.length = 0;
  await button(page).click();
  await expect(waiting(page)).toHaveCount(0);
  await expect(button(page)).toHaveCount(0);
  await expect(number(page)).toHaveCount(0);
  // Once each: nothing is downloaded twice.
  expect([...net.asked].sort()).toEqual(['1-1080', '1-320']);
  expect(await log(page)).toHaveLength(2);
});

test('with the small image in sight, the button is there without the number', async ({ page }) => {
  await open(page, { down: ['1-1080'] });
  await expect(button(page)).toBeVisible();
  await expect(number(page)).toHaveCount(0);
  await expect(page.locator('.ff-page:not([inert]) .ff-box > img').first()).toBeVisible();
});

test('a page that failed before the reader gets there is asked for again, once', async ({ page }) => {
  const net = await open(page, { down: ['2-1080', '2-320'] });
  await expect.poll(() => log(page)).toEqual([['error', 1]]);
  // Hidden, nobody finds its button.
  await expect(button(page)).toHaveCount(0);
  net.asked.length = 0;
  await goTo(page, 1);
  await expect.poll(() => log(page)).toEqual([['error', 1], ['error', 1]]);
  await expect(button(page)).toBeVisible();
  expect(net.asked.filter((name) => name === '2-1080').length).toBeGreaterThan(0);
  // The next time it works, and nobody has to press anything.
  net.down.clear();
  await goTo(page, 0);
  await goTo(page, 1);
  await expect(waiting(page)).toHaveCount(0);
  await expect(button(page)).toHaveCount(0);
});

test('when the connection comes back, everything that failed is asked for', async ({ page }) => {
  const net = await open(page, { down: ['1-1080', '2-1080'] });
  await expect.poll(async () => (await log(page)).length).toBe(2);
  net.down.clear();
  await online(page);
  await expect(page.locator('.ff-loading')).toHaveCount(0);
  await expect(page.locator('.ff-retry')).toHaveCount(0);
});

test('with the keyboard, and the focus is not lost', async ({ page }) => {
  const net = await open(page, { down: ['1-1080'] });
  await expect(button(page)).toBeVisible();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
  await expect(button(page)).toBeFocused();
  expect(await button(page).evaluate((el) => getComputedStyle(el).outlineWidth)).toBe('3px');
  net.down.clear();
  await page.keyboard.press('Enter');
  await expect(waiting(page)).toHaveCount(0);
  await expect(page.locator('.foliflip')).toBeFocused();
});

test('a drag that begins on the button turns the page and does not press it', async ({ page }) => {
  const net = await open(page, { down: ['1-1080'] });
  await expect(button(page)).toBeVisible();
  const box = (await button(page).boundingBox())!;
  net.asked.length = 0;
  await page.mouse.move(box.x + box.width - 5, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(20, box.y, { steps: 10 });
  await page.mouse.up();
  await expect.poll(() => log(page)).toContainEqual(['end', 1]);
  expect(net.asked.filter((name) => name.startsWith('1-'))).toEqual([]);
});

test('the hotspots of a page that failed still work', async ({ page }) => {
  await open(page, { down: ['1-1080', '1-320'] });
  await expect(button(page)).toBeVisible();
  await page.getByRole('button', { name: 'Add 1' }).click();
  expect(await log(page)).toContainEqual(['tap', 0]);
});

for (const direction of ['ltr', 'rtl'])
  test(`two pages, ${direction}: each has its number and its button`, async ({ page }) => {
    const net = await open(page, { down: ['2-320', '2-1080', '3-320', '3-1080'], viewport: WIDE, options: `{ initialPageIndex: 1, direction: '${direction}' }` });
    await expect(button(page)).toHaveCount(2);
    await expect(number(page)).toHaveText(['2', '3']);
    for (const n of [2, 3]) {
      const sheet = (await page.getByRole('group', { name: `Page ${n} of 6` }).boundingBox())!;
      const box = (await page.getByRole('group', { name: `Page ${n} of 6` }).getByRole('button', { name: 'Try again' }).boundingBox())!;
      expect(Math.abs(box.x + box.width / 2 - sheet.x - sheet.width / 2)).toBeLessThan(1.5);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    net.down.clear();
    await button(page).first().click();
    await expect(button(page)).toHaveCount(0);
    await expect(waiting(page)).toHaveCount(0);
  });

test('enlarged, the button also asks for the sharp image, and the page stays where it is', async ({ page }) => {
  const net = await open(page, { down: ['1-320', '1-1080', '1-2160'] });
  await expect(button(page)).toBeVisible();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(() => log(page)).toEqual([['error', 0], ['error', 0]]);
  const place = () => page.locator('.ff-stage > div').evaluate((el) => (el as HTMLElement).style.transform);
  const before = await place();
  net.down.clear();
  net.asked.length = 0;
  await button(page).click();
  const sharp = page.locator('.ff-box > div > img');
  await expect.poll(() => sharp.evaluate((img: HTMLImageElement) => [img.naturalWidth > 0, img.parentElement!.style.opacity])).toEqual([true, '1']);
  expect(net.asked.filter((name) => name === '1-2160')).toHaveLength(1);
  await expect(waiting(page)).toHaveCount(0);
  expect(await place()).toBe(before);
});

test('if only the sharp image failed, it comes with the connection', async ({ page }) => {
  const net = await open(page, { down: ['1-2160'] });
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(() => log(page)).toEqual([['error', 0]]);
  await expect(button(page)).toHaveCount(0);
  net.down.clear();
  await online(page);
  await expect(page.locator('.ff-box > div')).toHaveCSS('opacity', '1');
});

test('a larger size that loads takes the button away', async ({ page }) => {
  const book = makeBook();
  for (const it of book.pages) it.images.splice(2, 1, { width: 1600, src: it.images[0]!.src.replace('320', '1600') });
  await open(page, { book, down: ['1-1080'] });
  await expect(button(page)).toBeVisible();
  await page.setViewportSize({ width: 1700, height: 2300 });
  await expect(waiting(page)).toHaveCount(0);
  await expect(button(page)).toHaveCount(0);
});

test('a larger size that fails brings the number back if there is nothing else to see', async ({ page }) => {
  const book = makeBook();
  for (const it of book.pages) it.images.splice(2, 1, { width: 1600, src: it.images[0]!.src.replace('320', '1600') });
  await open(page, { book, down: ['1-320', '1-1600'] });
  await expect(waiting(page)).toHaveCount(1); // only the small one
  await expect(number(page)).toHaveCount(0);
  await page.setViewportSize({ width: 1700, height: 2300 });
  await expect(button(page)).toBeVisible();
  await expect(waiting(page)).toHaveCount(2);
  await expect(number(page)).toHaveText('1');
});

test('with the small image in sight, a hotspot in the middle can be tapped, and one under the button can be seen with the keyboard', async ({ page }) => {
  const book = makeBook();
  const spot = { ...book.pages[0]!.hotspots[0]!, x: 0.35, w: 0.3, h: 0.06 };
  book.pages[0]!.hotspots = [{ ...spot, y: 0.54, id: 'middle', label: 'Middle' }, { ...spot, y: 0.92, id: 'foot', label: 'Foot' }];
  await open(page, { book, down: ['1-1080'] });
  await expect(button(page)).toBeVisible();
  await expect(number(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Middle' }).click();
  expect(await log(page)).toEqual([['error', 0], ['tap', 0]]);
  /** What is in sight at the center of a hotspot. */
  const top = (name: string) =>
    page.getByRole('button', { name }).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)!.className;
    });
  expect(await top('Foot')).toBe('ff-retry');
  await page.locator('.foliflip').focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Foot' })).toBeFocused();
  expect(await top('Foot')).toBe('ff-hotspot');
  await page.keyboard.press('Tab');
  await expect(button(page)).toBeFocused();
  expect(await top('Foot')).toBe('ff-retry');
});

for (const down of [['1-320', '1-1080'], ['1-1080']])
  test(`in a small page the button is whole, without ${down.join(' and ')}`, async ({ page }) => {
    const book = makeBook();
    // So narrow that a browser would choose the small one.
    for (const { images } of book.pages) [images[0]!.width, images[1]!.width] = [20, 70];
    await open(page, { book, down, viewport: { width: 844, height: 160 }, options: "{ spread: 'single' }" });
    await expect(button(page)).toBeVisible();
    await expect(number(page)).toHaveCount(down.length - 1);
    const sheet = (await page.getByRole('group', { name: 'Page 1 of 6' }).boundingBox())!;
    const box = (await button(page).boundingBox())!;
    expect(sheet.height).toBeLessThan(100);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.y).toBeGreaterThanOrEqual(sheet.y);
    expect(box.y + box.height).toBeLessThanOrEqual(sheet.y + sheet.height);
  });

test('destroyed, it listens to nothing', async ({ page }) => {
  const net = await open(page, { down: ['1-1080', '1-2160'] });
  await expect(button(page)).toBeVisible();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => (await log(page)).length).toBe(2);
  await page.evaluate(() => (window as any).viewer.destroy());
  net.asked.length = 0;
  await online(page);
  // Another request, to know that the ones before it would have arrived.
  await page.evaluate(() => fetch('/fixture/last.svg'));
  expect(net.asked).toEqual(['last']);
});

test('the text of the button changes with labels', async ({ page }) => {
  await open(page, { down: ['1-1080'], options: "{ labels: { retry: 'Reintentar' } }" });
  await expect(button(page, 'Reintentar')).toBeVisible();
  await page.evaluate(() => (window as any).viewer.update({ labels: { retry: 'Tentar de novo' } }));
  await expect(button(page, 'Tentar de novo')).toBeVisible();
});

test('pages of the app: the number while they are empty, and the button if renderPage fails', async ({ page }) => {
  await page.route('**/fixture/**', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><link rel="stylesheet" href="/dist/style.css"><div id="v" style="height:90vh"></div>' }));
  await page.goto('/fixture/');
  await page.evaluate(async () => {
    const { createFlipBook } = await import('/dist/foliflip.min.js' as string);
    const w = window as any;
    w.fail = true;
    w.viewer = createFlipBook(document.getElementById('v')!, {
      pageCount: 2,
      spread: 'single',
      onError() {},
      async renderPage(i: number, el: HTMLElement) {
        if (i) el.textContent = 'Half';
        await new Promise<void>((done) => (w[`go${i}`] = done));
        if (w.fail) throw new Error('mine');
        el.textContent = `Ready ${i}`;
      },
    });
  });
  await expect(number(page)).toBeVisible();
  await expect(page.locator('.ff-page[inert] > .ff-number')).toBeHidden();
  await page.evaluate(() => (window as any).go0());
  await expect(button(page)).toBeVisible();
  await expect(number(page)).toBeVisible();
  await page.evaluate(() => void ((window as any).fail = false));
  await button(page).click();
  await page.evaluate(() => (window as any).go0());
  await expect(page.getByText('Ready 0')).toBeVisible();
  await expect(button(page)).toHaveCount(0);
  await expect(number(page)).toHaveCount(0);
  // What it wrote before it failed stays, without a number over it.
  await page.evaluate(() => ((window as any).fail = true, (window as any).go1()));
  await expect(page.locator('.ff-page[inert] > .ff-retry')).toHaveCount(1);
  await expect(page.locator('.ff-page[inert] > .ff-number')).toHaveCount(0);
});

// The browser writes the last two in another way.
for (const [kind, base, end] of [['plain', '', ''], ['with an accent', 'ñ', ''], ['with a comma at the end', '', '?v=1,']] as const)
  test(`a failure that the browser keeps is asked for again: ${kind}`, async ({ page }) => {
    // A real server: with page.route, the browser keeps nothing.
    let down = true;
    const asked: string[] = [];
    const server = createServer((req, res) => {
      const name = decodeURIComponent(new URL(req.url!, 'http://x').pathname).slice(1, -4);
      asked.push(name);
      res.writeHead(down ? 404 : 200, { 'content-type': 'image/svg+xml', 'cache-control': 'max-age=3600' }).end(down ? '' : svg(1000));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    await page.setViewportSize(PHONE);
    await page.goto('/');
    await page.evaluate(() => {
      document.body.innerHTML = '<div id="v" style="height:90vh"></div>';
    });
    const book = makeBook(base);
    for (const it of book.pages) for (const image of it.images) image.src += end;
    await show(page, book, `{ baseUrl: 'http://127.0.0.1:${(server.address() as AddressInfo).port}/' }`);
    await expect(button(page)).toBeVisible();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect.poll(async () => (await log(page)).filter(([, i]) => i === 0).length).toBe(2);
    down = false;
    asked.length = 0;
    await button(page).click();
    await expect(waiting(page)).toHaveCount(0);
    await expect(page.locator('.ff-box > div')).toHaveCSS('opacity', '1');
    await expect(button(page)).toHaveCount(0);
    expect(asked).toEqual(expect.arrayContaining(['1-320', '1-1080', '1-2160'].map((name) => base + name)));
    server.close();
    server.closeAllConnections();
  });
