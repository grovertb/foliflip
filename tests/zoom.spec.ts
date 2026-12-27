import { expect, test, type Page } from '@playwright/test';

const WIDE = { width: 1200, height: 800 };
const PHONE = { width: 390, height: 780 };

const makeBook = (count: number, hotspots: object[] = []) => ({
  format: 1,
  title: 'Catalogue',
  lang: 'en',
  pages: Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    width: 1000,
    height: 1400,
    alt: `Picture ${i + 1}`,
    images: [320, 1080, 2160].map((width) => ({ width, src: `img/${i + 1}-${width}.svg`, ...(width === 2160 && { use: 'zoom' }) })),
    hotspots,
  })),
});

async function open(page: Page, { viewport = PHONE, book = makeBook(8) as object | null, options = '{}', missing = false } = {}) {
  const requested: string[] = [];
  await page.route('**/fixture/**', async (route) => {
    const image = /img\/(\d+)-(\d+)\.svg/.exec(route.request().url());
    if (!image)
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><meta name="viewport" content="width=device-width"><base href="/fixture/"><link rel="stylesheet" href="/dist/style.css"><style>body{margin:0}#v{height:100vh}</style><div id="v"></div>',
      });
    requested.push(`${image[1]}-${image[2]}`);
    if (missing && image[2] === '2160') return route.fulfill({ status: 404 });
    await route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="${image[2]}" height="${Number(image[2]) * 1.4}"><rect width="100%" height="100%" fill="#cde"/></svg>` }).catch(() => {});
  });
  await page.setViewportSize(viewport);
  await page.goto('/fixture/');
  await page.evaluate(
    async ([book, options]) => {
      const { createFlipBook } = await import('/dist/foliflip.min.js' as string);
      const { hotspots } = await import('/dist/hotspots.min.js' as string);
      const { zoom } = await import('/dist/zoom.min.js' as string);
      const log: any[] = ((window as any).log = []);
      (window as any).viewer = createFlipBook(document.getElementById('v')!, {
        ...(book && { book }),
        plugins: [zoom(), hotspots()],
        onHotspotTap: (e: any) => log.push(['tap', e.hotspot.id]),
        onTurnStart: () => log.push(['start']),
        onTurnEnd: (e: any) => log.push(['end', e.completed]),
        onError: (e: any) => log.push(['error', e.pageIndex]),
        ...new Function('log', `return ${options}`)(log),
      });
    },
    [book, options] as const,
  );
  return requested;
}
const log = (page: Page) => page.evaluate(() => (window as any).log as any[][]);
/** Scale and offset of the book, from what is on the screen. */
const view = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('.ff-book')!;
    const r = el.getBoundingClientRect();
    return { scale: r.width / el.offsetWidth, x: r.left, y: r.top, right: r.right, bottom: r.bottom, index: (window as any).viewer.pageIndex as number };
  });
const rest = async (page: Page) => {
  await page.waitForTimeout(60);
  // What was seen the last time does not count: a slow browser may not have moved yet.
  await page.evaluate(() => Object.assign(window, { same: 0, last: '' }));
  await page.waitForFunction(() => {
    const now = JSON.stringify(document.querySelector('.ff-book')!.getBoundingClientRect());
    const w = window as any;
    w.same = w.last === now ? (w.same ?? 0) + 1 : 0;
    w.last = now;
    return w.same > 6;
  });
};
/** The same as in viewer.spec.ts: time only passes with page.clock.runFor(). */
const stopClock = async (page: Page) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(60_000);
};
type P = [number, number];
async function touch(page: Page) {
  test.skip(test.info().project.name !== 'chromium', 'Only Chromium lets a test touch the screen');
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: P[] = []) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const move = async (from: P[], to: P[], steps = 8) => {
    for (let i = 1; i <= steps; i++) {
      await send('touchMove', from.map(([x, y], k) => [x + ((to[k]![0] - x) * i) / steps, y + ((to[k]![1] - y) * i) / steps]));
      await page.waitForTimeout(16);
    }
  };
  const pinch = async (from: P[], to: P[]) => {
    await send('touchStart', from);
    await move(from, to);
    await send('touchEnd');
    await rest(page);
  };
  const swipe = async (from: P, to: P, hold = 0) => {
    await send('touchStart', [from]);
    await move([from], [to]);
    await page.waitForTimeout(hold);
    await send('touchEnd');
    await rest(page);
  };
  // Sent together: a busy page must not make the gesture longer.
  const tap = async (at: P, times = 1) => {
    await Promise.all(Array.from({ length: times }, () => [send('touchStart', [at]), send('touchEnd')]).flat());
  };
  return { send, move, pinch, swipe, tap };
}

test('pinching enlarges around the fingers, one finger moves the page and never turns it', async ({ page }) => {
  await open(page);
  const { pinch, swipe } = await touch(page);
  const before = await view(page);
  await pinch([[150, 300], [250, 300]], [[50, 300], [350, 300]]);
  const after = await view(page);
  expect(after.scale).toBeCloseTo(3, 1);
  // What was between the fingers is still there.
  expect((200 - after.x) / after.scale).toBeCloseTo(200 - before.x, 0);
  expect((300 - after.y) / after.scale).toBeCloseTo(300 - before.y, 0);

  await swipe([300, 400], [200, 350], 150);
  const moved = await view(page);
  // The first pixels only tell a move from a tap.
  expect(Math.abs(moved.x - after.x + 90)).toBeLessThan(11);
  expect(Math.abs(moved.y - after.y + 45)).toBeLessThan(11);
  for (let i = 0; i < 8; i++) await swipe([370, 700], [20, 100]);
  const end = await view(page);
  // It stops at the edges of the page.
  expect(end.right).toBeCloseTo(390, 0);
  expect(end.index).toBe(0);
  expect(await log(page)).toEqual([]);

  await pinch([[50, 300], [350, 300]], [[190, 300], [210, 300]]);
  expect(await view(page)).toEqual(before);
  await swipe([360, 400], [30, 400]);
  await expect.poll(async () => (await view(page)).index).toBe(1);
});

test('pinching goes from 1 to 4 times, with no zoom of the whole site', async ({ page }) => {
  await open(page);
  const { pinch } = await touch(page);
  await pinch([[190, 300], [210, 300]], [[10, 300], [380, 300]]);
  expect((await view(page)).scale).toBeCloseTo(4, 2);
  await pinch([[10, 300], [380, 300]], [[190, 300], [210, 300]]);
  expect((await view(page)).scale).toBe(1);
  expect(await page.evaluate(() => visualViewport!.scale)).toBe(1);
});

test('lifting one finger of a pinch keeps moving with the other, without a jump', async ({ page }) => {
  await open(page);
  const { send, move } = await touch(page);
  await send('touchStart', [[150, 300], [250, 300]]);
  await move([[150, 300], [250, 300]], [[50, 300], [350, 300]]);
  const a = await view(page);
  await send('touchEnd', [[50, 300]]).catch(() => {});
  await send('touchMove', [[50, 300]]);
  const b = await view(page);
  expect(Math.abs(b.x - a.x)).toBeLessThan(3);
  await send('touchEnd');
});

test('a second finger during a turn gives the sheet back and zooms', async ({ page }) => {
  await open(page);
  const { send, move } = await touch(page);
  await send('touchStart', [[350, 400]]);
  await move([[350, 400]], [[200, 400]]);
  await expect(page.locator('.ff-turning')).toHaveCount(1);
  await send('touchStart', [[200, 400], [300, 400]]);
  await move([[200, 400], [300, 400]], [[100, 400], [350, 400]]);
  await send('touchEnd');
  await rest(page);
  await expect.poll(() => log(page)).toEqual([['start'], ['end', false]]);
  const v = await view(page);
  expect(v.scale).toBeGreaterThan(2);
  expect(v.index).toBe(0);
});

test('a double tap enlarges at the finger and another one goes back', async ({ page }) => {
  await open(page);
  const { tap } = await touch(page);
  const before = await view(page);
  await tap([100, 300], 2);
  await rest(page);
  const after = await view(page);
  expect(after.scale).toBeCloseTo(2.5, 2);
  expect((100 - after.x) / after.scale).toBeCloseTo(100 - before.x, 0);
  // At rest it has no layer of its own, so the browser draws it sharp.
  expect(await page.locator('.ff-stage>div').evaluate((el) => el.style.willChange)).toBe('');
  await page.waitForTimeout(400);
  await tap([200, 300], 2);
  await rest(page);
  expect(await view(page)).toEqual(before);
});

test('hotspots answer at once with and without zoom, and do not zoom', async ({ page }) => {
  await open(page, { book: makeBook(4, [{ id: 'all', x: 0, y: 0, w: 1, h: 1, label: 'All', data: {} }]) });
  const { tap, pinch, swipe, send, move } = await touch(page);
  await tap([200, 300]);
  await tap([200, 300]);
  await expect.poll(() => log(page)).toEqual([['tap', 'all'], ['tap', 'all']]);
  expect((await view(page)).scale).toBe(1);
  // The first finger had begun to lift the sheet: the next tap still counts.
  await send('touchStart', [[350, 400]]);
  await move([[350, 400]], [[300, 400]]);
  await send('touchStart', [[300, 400], [350, 400]]);
  await move([[300, 400], [350, 400]], [[100, 400], [350, 400]]);
  await send('touchEnd');
  await rest(page);
  await pinch([[150, 300], [250, 300]], [[100, 300], [300, 300]]);
  await swipe([300, 400], [200, 350]);
  expect((await log(page)).filter((l) => l[0] === 'tap')).toHaveLength(2);
  await tap([200, 300]);
  await expect.poll(async () => (await log(page)).filter((l) => l[0] === 'tap').length).toBe(3);
});

test('asks for the sharpest image above 1.5 times, for one page, and lets it go', async ({ page }) => {
  const requested = await open(page, { viewport: WIDE, options: '{ initialPageIndex: 1 }' });
  const big = () => requested.filter((r) => r.endsWith('2160'));
  await page.mouse.move(400, 300);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -25);
  await expect.poll(async () => (await view(page)).scale).toBeCloseTo(1.28, 2);
  // Time for the zoom to rest: that is when it would ask for the image.
  await page.waitForTimeout(300);
  expect(big()).toEqual([]);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -25);
  await page.keyboard.up('Control');
  await expect.poll(big).toEqual(['2-2160']);
  await expect.poll(() => page.locator('.ff-box>div[style*="opacity"]').evaluate((el) => (el as HTMLElement).style.opacity)).toBe('1');
  // To the page on the right.
  await page.mouse.wheel(900, 0);
  await expect.poll(big).toEqual(['2-2160', '3-2160']);
  await expect(page.locator('img[src$="2160.svg"]')).toHaveCount(1);
  await page.locator('.foliflip').focus();
  await page.keyboard.press('Escape');
  await rest(page);
  await expect(page.locator('img[src$="2160.svg"]')).toHaveCount(0);
});

test('a sharp image that fails is reported and leaves the normal one', async ({ page }) => {
  await open(page, { missing: true });
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(() => log(page)).toEqual([['error', 0]]);
  await expect(page.locator('.ff-box>div').first()).toHaveCSS('opacity', '0');
});

test('buttons, keys and focus', async ({ page }) => {
  await open(page, { viewport: WIDE, book: makeBook(6, [{ id: 'low', x: 0.8, y: 0.9, w: 0.2, h: 0.1, label: 'Low', data: {} }]), options: "{ labels: { zoomIn: 'Acercar', zoomOut: 'Alejar' } }" });
  const less = page.getByRole('button', { name: 'Alejar' });
  const more = page.getByRole('button', { name: 'Acercar' });
  await expect(less).toHaveAttribute('aria-disabled', 'true');
  await more.click();
  await rest(page);
  expect((await view(page)).scale).toBeCloseTo(2.5, 2);
  await more.click();
  await rest(page);
  expect((await view(page)).scale).toBe(4);
  await expect(more).toHaveAttribute('aria-disabled', 'true');
  // The arrows move the page instead of turning it.
  await page.locator('.foliflip').focus();
  const a = await view(page);
  await page.keyboard.press('ArrowDown');
  await rest(page);
  expect((await view(page)).y).toBeLessThan(a.y - 100);
  await page.keyboard.press('ArrowRight');
  await rest(page);
  expect((await view(page)).index).toBe(0);
  await page.keyboard.press('Tab');
  await rest(page);
  await expect(page.getByRole('button', { name: 'Low' })).toBeInViewport();
  await page.keyboard.press('Escape');
  await rest(page);
  expect((await view(page)).scale).toBe(1);
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await view(page)).index).toBe(1);
});

test('on its way back to normal size, nothing stops it halfway', async ({ page }) => {
  await open(page, { viewport: WIDE });
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await rest(page);
  await page.locator('.foliflip').focus();
  // Both keys in the same task: the glide has just begun.
  await page.evaluate(() => { for (const key of ['Escape', 'ArrowRight']) document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, composed: true })); });
  await expect.poll(async () => (await view(page)).index).toBe(1);
  await rest(page);
  expect((await view(page)).scale).toBe(1);
});

test.describe('something new while it is getting there', () => {
  const start = async (page: Page, options = '{}') => {
    await open(page, { viewport: WIDE, options });
    await page.locator('.foliflip').focus();
    await stopClock(page);
  };
  const press = (page: Page, name: string) => page.getByRole('button', { name }).evaluate((el) => (el as HTMLElement).click());
  const wheel = (page: Page, init: { deltaY: number; ctrlKey?: boolean }) =>
    page.locator('.ff-stage').evaluate((el, init) => el.dispatchEvent(new WheelEvent('wheel', { clientX: 600, clientY: 300, bubbles: true, cancelable: true, ...init })), init);

  for (const before of [0, 32, 100])
    test(`the wheel moves the page and the zoom goes on, after ${before} ms`, async ({ page }) => {
      await start(page);
      await press(page, 'Zoom in');
      await page.clock.runFor(600);
      const alone = await view(page);
      await page.keyboard.press('Escape');
      await page.clock.runFor(600);

      await press(page, 'Zoom in');
      if (before) await page.clock.runFor(before);
      // One in each frame, as a trackpad does.
      for (let i = 0; i < 5; i++) {
        await wheel(page, { deltaY: 10 });
        await page.clock.runFor(16);
      }
      await page.clock.runFor(600);
      const v = await view(page);
      expect(v.scale).toBeCloseTo(2.5, 2);
      expect(v.y).toBeCloseTo(alone.y - 50, 0);
    });

  test('Ctrl and the wheel begin from the size it was going to', async ({ page }) => {
    await start(page);
    await press(page, 'Zoom in');
    await page.clock.runFor(32);
    await wheel(page, { deltaY: -25, ctrlKey: true });
    await page.clock.runFor(600);
    expect((await view(page)).scale).toBeCloseTo(2.5 * Math.exp(0.25), 2);
    await wheel(page, { deltaY: 25, ctrlKey: true });
    await page.clock.runFor(600);
    expect((await view(page)).scale).toBeCloseTo(2.5, 2);
  });

  test('Escape and the button bring it back, also before the first frame', async ({ page }) => {
    await start(page);
    const before = await view(page);
    for (const back of [() => page.keyboard.press('Escape'), () => press(page, 'Zoom out')])
      for (const ms of [0, 32]) {
        await press(page, 'Zoom in');
        if (ms) await page.clock.runFor(ms);
        await back();
        await page.clock.runFor(600);
        expect(await view(page)).toEqual(before);
      }
  });

  test('twice in a row counts twice, with + and with the buttons', async ({ page }) => {
    await start(page);
    for (const [act, scale] of [
      [() => page.keyboard.press('+'), 2.25],
      [() => page.keyboard.press('-'), 1],
      [() => press(page, 'Zoom in'), 4],
      [() => press(page, 'Zoom out'), 1],
    ] as const) {
      await act();
      await act();
      await page.clock.runFor(600);
      expect((await view(page)).scale).toBeCloseTo(scale, 5);
    }
  });
});

test('a limit that makes no sense is refused', async ({ page }) => {
  await open(page);
  const names = await page.evaluate(async () => {
    const { zoom } = await import('/dist/zoom.min.js' as string);
    return [0.5, NaN, Infinity, 1].map((max) => {
      try {
        return zoom({ max }).name;
      } catch (e: any) {
        return e.name;
      }
    });
  });
  expect(names).toEqual(['RangeError', 'RangeError', 'RangeError', 'zoom']);
});

test('turning the page from the app zooms out, and a resize keeps it in place', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await rest(page);
  await page.setViewportSize({ width: 500, height: 700 });
  await rest(page);
  const v = await view(page);
  expect(v.scale).toBeCloseTo(2.5, 2);
  expect(v.x).toBeLessThanOrEqual(0.5);
  expect(v.right).toBeGreaterThanOrEqual(499.5);
  await page.evaluate(() => (window as any).viewer.next());
  await expect.poll(async () => (await view(page)).index).toBe(1);
  await rest(page);
  expect((await view(page)).scale).toBe(1);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await rest(page);
  await page.evaluate(() => (window as any).viewer.goTo(4, { animate: false }));
  expect(await view(page)).toMatchObject({ scale: 1, index: 4 });
});

test('works without a book: renderZoom draws the sharp page, and is cancelled', async ({ page }) => {
  await open(page, {
    book: null,
    options: `{ pageCount: 4, renderPage: (i, el) => { el.textContent = 'Page ' + i; },
      renderZoom: async (i, el, { signal }) => { log.push(['zoom', i]); el.textContent = 'Sharp'; signal.addEventListener('abort', () => log.push(['gone', i])); } }`,
  });
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(() => log(page)).toEqual([['zoom', 0]]);
  await expect(page.getByText('Sharp')).toBeVisible();
  await page.evaluate(() => (window as any).viewer.destroy());
  expect(await log(page)).toEqual([['zoom', 0], ['gone', 0]]);
  await expect(page.locator('#v')).toBeEmpty();
});

test('the mouse drags the enlarged page and does not lift corners', async ({ page }) => {
  await open(page, { viewport: WIDE });
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await rest(page);
  const a = await view(page);
  await page.mouse.move(600, 400);
  await page.mouse.down();
  await page.mouse.move(560, 340, { steps: 6 });
  await page.waitForTimeout(120);
  await page.mouse.up();
  await rest(page);
  const b = await view(page);
  expect(Math.abs(b.y - a.y + 55)).toBeLessThan(6);
  expect(b.index).toBe(0);
  expect(await log(page)).toEqual([]);
});

test('news from the viewer do not leave the zoom halfway', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.waitForTimeout(60);
  await page.evaluate(() => (window as any).viewer.update({ labels: { next: 'Forward' } }));
  await rest(page);
  expect((await view(page)).scale).toBeCloseTo(2.5, 2);
  await page.keyboard.press('Escape');
  await rest(page);
  // The sheet lands while the pinch comes back to 1.
  const { send, move } = await touch(page);
  await send('touchStart', [[350, 400]]);
  await move([[350, 400]], [[200, 400]], 4);
  await send('touchStart', [[200, 400], [300, 400]]);
  await move([[200, 400], [300, 400]], [[230, 400], [270, 400]], 2);
  await send('touchEnd');
  await rest(page);
  await page.waitForTimeout(700);
  expect((await view(page)).scale).toBe(1);
});

test('enlarging while the sheet turns lasts', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Next page' }).click();
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => (await view(page)).index).toBe(1);
  await rest(page);
  await page.waitForTimeout(600);
  expect((await view(page)).scale).toBeCloseTo(2.5, 2);
});

test('hidden in the middle of a pinch, or without room, it does not break', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  const { send, move } = await touch(page);
  const box = (css: string) => page.evaluate((css) => (document.getElementById('v')!.style.cssText = css), css);
  await send('touchStart', [[150, 300], [250, 300]]);
  await move([[150, 300], [250, 300]], [[100, 300], [300, 300]]);
  await box('display:none');
  await move([[100, 300], [300, 300]], [[90, 300], [310, 300]], 2);
  await send('touchEnd');
  await box('');
  await rest(page);
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await rest(page);
  expect((await view(page)).scale).toBe(1);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await rest(page);
  const before = await view(page);
  await box('display:none');
  await page.waitForTimeout(50);
  await box('');
  await rest(page);
  expect(await view(page)).toEqual(before);

  await page.evaluate(() => (window as any).viewer.destroy());
  await open(page, { viewport: { width: 390, height: 60 } });
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.waitForTimeout(400);
  expect(errors).toEqual([]);
});

test('a wider stage leaves no gap beside the enlarged page', async ({ page }) => {
  await open(page, { viewport: { width: 1400, height: 600 }, options: '{ initialPageIndex: 1 }' });
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await rest(page);
  await page.mouse.move(600, 300);
  await page.mouse.wheel(3000, 0);
  await rest(page);
  await page.setViewportSize({ width: 1700, height: 600 });
  await rest(page);
  const v = await view(page);
  expect(v.x).toBeLessThanOrEqual(0.5);
  expect(v.right).toBeGreaterThanOrEqual(1699.5);
});

test('with reduced motion nothing glides', async ({ page }) => {
  await open(page, { options: "{ motion: 'reduced' }" });
  await page.getByRole('button', { name: 'Zoom in' }).click();
  const { send, move } = await touch(page);
  await send('touchStart', [[200, 400]]);
  await move([[200, 400]], [[280, 450]]);
  const a = await view(page);
  await send('touchEnd');
  await page.waitForTimeout(100);
  expect(await view(page)).toEqual(a);
});

test('inside a shadow root the corner stays down when enlarged', async ({ page }) => {
  await open(page, { viewport: WIDE });
  await page.evaluate(async () => {
    const w = window as any;
    w.viewer.destroy();
    const root = document.getElementById('v')!.attachShadow({ mode: 'open' });
    root.innerHTML = '<link rel="stylesheet" href="/dist/style.css"><div style="height:800px"></div>';
    await new Promise((done) => (root.querySelector('link')!.onload = done));
    const { createFlipBook } = await import('/dist/foliflip.min.js' as string);
    const { zoom } = await import('/dist/zoom.min.js' as string);
    w.viewer = createFlipBook(root.querySelector('div'), { pageCount: 6, initialPageIndex: 1, renderPage() {}, plugins: [zoom()] });
  });
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await rest2(page);
  await page.mouse.move(600, 300);
  await page.mouse.wheel(3000, 3000);
  await page.mouse.move(1100, 650);
  await page.mouse.move(1190, 730, { steps: 4 });
  await page.waitForTimeout(200);
  await expect(page.locator('.ff-over')).toBeHidden();
});
const rest2 = (page: Page) => page.waitForTimeout(400);

for (const width of [320, 360, 390])
  test(`the four buttons fit in ${width} px`, async ({ page }) => {
    await open(page, { viewport: { width, height: 640 } });
    for (const b of await page.locator('.ff-button').all()) {
      const box = (await b.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
  });

test('pinching a sheet that is still falling enlarges the new page', async ({ page }) => {
  await open(page);
  const { send, move } = await touch(page);
  await page.getByRole('button', { name: 'Next page' }).click();
  await page.waitForTimeout(300);
  await send('touchStart', [[150, 300]]);
  await send('touchStart', [[150, 300], [250, 300]]);
  await move([[150, 300], [250, 300]], [[80, 300], [340, 300]]);
  await send('touchEnd');
  await expect.poll(async () => (await view(page)).index).toBe(1);
  await rest(page);
  expect((await view(page)).scale).toBeCloseTo(2.6, 1);
});

test('a finger on the way back to normal size turns the page', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await rest(page);
  const { swipe } = await touch(page);
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await page.waitForTimeout(40);
  await swipe([360, 400], [30, 400]);
  await expect.poll(async () => (await view(page)).index).toBe(1);
  expect((await view(page)).scale).toBe(1);
});

test('turning the phone keeps the place, and an update keeps a zoom made during a turn', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await rest(page);
  const middle = (v: Awaited<ReturnType<typeof view>>, height: number) => (height / 2 - v.y) / (v.bottom - v.y);
  const stage = () => page.locator('.ff-stage').evaluate((el) => el.clientHeight);
  const before = middle(await view(page), await stage());
  await page.setViewportSize({ width: 780, height: 390 });
  await rest(page);
  expect(middle(await view(page), await stage())).toBeCloseTo(before, 2);
  await page.setViewportSize(PHONE);
  await page.keyboard.press('Escape');
  await rest(page);
  await page.getByRole('button', { name: 'Next page' }).click();
  await page.waitForTimeout(150);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.waitForTimeout(100);
  await page.evaluate(() => (window as any).viewer.update({ onError: () => {} }));
  await expect.poll(async () => (await view(page)).index).toBe(1);
  await rest(page);
  await page.waitForTimeout(400);
  expect((await view(page)).scale).toBeCloseTo(2.5, 2);
});

test.describe('what gets the focus while it moves', () => {
  const corners = [
    { id: 'a', x: 0, y: 0, w: 0.2, h: 0.1, label: 'First', data: {} },
    { id: 'b', x: 0.8, y: 0.9, w: 0.2, h: 0.1, label: 'Last', data: {} },
  ];
  const start = async (page: Page, options = '{}') => {
    await open(page, { viewport: WIDE, book: makeBook(6, corners), options });
    await expect(page.locator('.ff-page:not([inert]) .ff-hotspot').first()).toBeVisible();
    await page.locator('.foliflip').focus();
    await stopClock(page);
  };
  /** In the page that can be used. */
  const spot = (page: Page, name: string) => page.locator('.ff-page:not([inert])').getByRole('button', { name });

  for (const [when, before] of [['before it moves', 0], ['when it has just begun', 32], ['halfway', 100]] as const)
    for (const [key, name] of [['Tab', 'First'], ['Shift+Tab', 'Last']] as const)
      test(`${key} ${when} does not stop the zoom, and shows what it finds`, async ({ page }) => {
        await start(page);
        // Backwards, from the first button of the bar.
        if (key === 'Shift+Tab') await page.getByRole('button', { name: 'Zoom out' }).focus();
        await page.getByRole('button', { name: 'Zoom in' }).evaluate((el) => (el as HTMLElement).click());
        if (before) await page.clock.runFor(before);
        await page.keyboard.press(key);
        await expect(spot(page, name)).toBeFocused();
        await page.clock.runFor(600);
        expect((await view(page)).scale).toBeCloseTo(2.5, 2);
        await expect(spot(page, name)).toBeInViewport({ ratio: 0.99 });
      });

  test('several in a row end in the last one', async ({ page }) => {
    await start(page);
    await page.keyboard.press('Tab');
    await page.keyboard.press('+');
    await page.keyboard.press('+');
    await page.clock.runFor(48);
    await page.keyboard.press('Tab');
    await page.clock.runFor(48);
    await page.keyboard.press('Shift+Tab');
    await page.clock.runFor(48);
    await page.keyboard.press('Tab');
    await expect(spot(page, 'Last')).toBeFocused();
    await page.clock.runFor(600);
    expect((await view(page)).scale).toBeGreaterThan(1.4);
    await expect(spot(page, 'Last')).toBeInViewport({ ratio: 0.99 });
  });

  test('an arrow does not stop the zoom either', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Zoom in' }).evaluate((el) => (el as HTMLElement).click());
    await page.clock.runFor(32);
    await page.keyboard.press('ArrowDown');
    await page.clock.runFor(600);
    const v = await view(page);
    expect(v.scale).toBeCloseTo(2.5, 2);
    expect(v.index).toBe(0);
  });

  for (const [key, name] of [['Tab', 'First'], ['Shift+Tab', 'Last']] as const)
    test(`${key} on the way back lets it get there`, async ({ page }) => {
      await start(page);
      const before = await view(page);
      await page.getByRole('button', { name: 'Zoom in' }).evaluate((el) => (el as HTMLElement).click());
      await page.clock.runFor(600);
      await page.keyboard.press('Escape');
      await page.clock.runFor(32);
      if (key === 'Shift+Tab') await page.getByRole('button', { name: 'Zoom out' }).focus();
      await page.keyboard.press(key);
      await expect(spot(page, name)).toBeFocused();
      await page.clock.runFor(600);
      expect(await view(page)).toEqual(before);
    });

  for (const [key, name] of [['Tab', 'First'], ['Shift+Tab', 'Last']] as const)
    test(`${key} during a turn does not stop it, nor the zoom`, async ({ page }) => {
      await start(page, "{ spread: 'single' }");
      // Enlarged when it begins, it goes back to its size.
      await page.getByRole('button', { name: 'Zoom in' }).evaluate((el) => (el as HTMLElement).click());
      await page.clock.runFor(600);
      const press = async () => {
        if (key === 'Shift+Tab') await page.getByRole('button', { name: 'Zoom out' }).focus();
        await page.keyboard.press(key);
        await expect(spot(page, name)).toBeFocused();
      };
      await page.evaluate(() => (window as any).viewer.next());
      await page.clock.runFor(100);
      await press();
      await page.clock.runFor(1000);
      expect(await view(page)).toMatchObject({ scale: 1, index: 1 });
      // Its page is hidden now, and the focus is not lost.
      await expect(page.locator('.foliflip')).toBeFocused();
      // Enlarged in the meantime, the new page stays large.
      await page.evaluate(() => (window as any).viewer.next());
      await page.clock.runFor(100);
      await page.getByRole('button', { name: 'Zoom in' }).evaluate((el) => (el as HTMLElement).click());
      await page.clock.runFor(32);
      await press();
      await page.clock.runFor(1000);
      expect((await view(page)).index).toBe(2);
      expect((await view(page)).scale).toBeCloseTo(2.5, 2);
      await expect(page.locator('.foliflip')).toBeFocused();
      await page.keyboard.press('Tab');
      await page.clock.runFor(600);
      await expect(spot(page, 'First')).toBeInViewport({ ratio: 0.99 });
    });
});
