import { expect, test, type Page } from '@playwright/test';

const WIDE = { width: 1200, height: 800 };
const PHONE = { width: 390, height: 780 };

async function open(page: Page, query = '', viewport = WIDE) {
  await page.setViewportSize(viewport);
  await page.goto('/' + query);
  await page.waitForFunction(() => 'example' in window);
}
const state = (page: Page) =>
  page.evaluate(() => {
    const { viewer, log } = (window as any).example;
    return { index: viewer.pageIndex as number, visible: viewer.visiblePages as number[], log: log as any[][], mounted: document.querySelectorAll('.ff-page:not(.ff-paper)').length };
  });
const idle = async (page: Page) => {
  await page.waitForFunction(() => {
    const { log } = (window as any).example;
    const count = (name: string) => log.filter((l: any[]) => l[0] === name).length;
    return count('start') === count('end');
  });
};
/** From here on, time only passes with page.clock.runFor(): the test machine does not decide where the sheet is. */
const stopClock = async (page: Page) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(60_000);
};
/** The whole book in client coordinates. */
const bookBox = async (page: Page) => (await page.locator('.ff-book').boundingBox())!;

async function drag(page: Page, from: [number, number], to: [number, number], { steps = 12, pause = 0, release = true } = {}) {
  await page.mouse.move(...from);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps);
    if (pause) await page.waitForTimeout(pause);
  }
  if (release) await page.mouse.up();
}

/** Real touch input: the browser decides whether it scrolls, as on a phone. */
async function swipe(page: Page, from: [number, number], to: [number, number], { steps = 10, pause = 16, release = true, clock = false } = {}) {
  test.skip(test.info().project.name !== 'chromium', 'Only Chromium lets a test touch the screen');
  const cdp = await page.context().newCDPSession(page);
  const send = (type: string, x?: number, y?: number) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: x === undefined ? [] : [{ x, y: y! }] });
  await send('touchStart', ...from);
  for (let i = 1; i <= steps; i++) {
    await send('touchMove', from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps);
    await (clock ? page.clock.runFor(pause) : page.waitForTimeout(pause));
  }
  if (release) await send('touchEnd');
  return { cdp, send };
}

test.describe('two pages', () => {
  test('buttons, keyboard and methods turn the pages', async ({ page }) => {
    await open(page);
    expect((await state(page)).visible).toEqual([0]);
    await page.getByRole('button', { name: 'Next page' }).click();
    await idle(page);
    expect((await state(page)).visible).toEqual([1, 2]);
    await page.locator('.foliflip').focus();
    await page.keyboard.press('ArrowRight');
    await idle(page);
    await page.keyboard.press('PageUp');
    await idle(page);
    expect((await state(page)).visible).toEqual([1, 2]);
    await page.keyboard.press('End');
    await idle(page);
    expect((await state(page)).visible).toEqual([15]);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Home');
    await idle(page);
    expect((await state(page)).visible).toEqual([0]);
    await page.evaluate(() => (window as any).example.viewer.goTo(7, { animate: false }));
    expect(await state(page)).toMatchObject({ index: 7, visible: [7, 8], mounted: 6 });
    await expect(page.locator('.ff-status')).toHaveText('Pages 8 and 9 of 16');
  });

  test('pressing next quickly loses no page', async ({ page }) => {
    await open(page);
    await page.evaluate(() => { const { viewer } = (window as any).example; for (let i = 0; i < 4; i++) viewer.next(); });
    await idle(page);
    const { visible, log } = await state(page);
    expect(visible).toEqual([7, 8]);
    expect(log.filter((l) => l[0] === 'page').map((l) => l[1])).toEqual([1, 3, 5, 7]);
  });

  test('dragging turns forward, back, and gives up when released early', async ({ page }) => {
    await open(page, '?page=3');
    const b = await bookBox(page);
    const right = b.x + b.width - 12, left = b.x + 12, low = b.y + b.height - 12;
    await drag(page, [right, low], [left + 40, low - 60]);
    await idle(page);
    expect((await state(page)).visible).toEqual([5, 6]);
    await drag(page, [left, low], [right - 40, low - 60]);
    await idle(page);
    expect((await state(page)).visible).toEqual([3, 4]);
    await drag(page, [right, low], [right - 90, low - 40], { pause: 8 });
    await page.waitForTimeout(100);
    await idle(page);
    const s = await state(page);
    expect(s.visible).toEqual([3, 4]);
    expect(s.log.at(-1)).toEqual(['end', 3, false]);
  });

  test('a straight vertical pull lifts the corner; one from the middle does not', async ({ page }) => {
    await open(page, '?page=3');
    const b = await bookBox(page);
    await drag(page, [b.x + b.width - 20, b.y + 20], [b.x + b.width - 24, b.y + 120], { release: false });
    expect((await state(page)).log.at(-1)).toEqual(['start', 3, 5]);
    await page.mouse.up();
    await idle(page);
    const count = (await state(page)).log.length;
    await drag(page, [b.x + b.width * 0.75, b.y + 200], [b.x + b.width * 0.75, b.y + 400]);
    expect((await state(page)).log.length).toBe(count);
  });

  test('releasing the mouse out of the book, even unseen, ends the drag', async ({ page }) => {
    await open(page, '?page=3');
    const b = await bookBox(page);
    const x = b.x + b.width - 12, y = b.y + b.height - 12;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 2, y);
    // As if the button went up out of the window.
    await page.evaluate(() => window.addEventListener('pointerup', (e) => e.stopImmediatePropagation(), { capture: true, once: true }));
    await page.mouse.up();
    await page.mouse.move(b.x + 200, y - 50, { steps: 5 });
    await page.waitForTimeout(100);
    expect((await state(page)).log).toEqual([]);
  });

  test('a sheet can be caught in the air without a jump', async ({ page }) => {
    await open(page, '?page=3');
    const b = await bookBox(page);
    await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5);
    await stopClock(page);
    await page.evaluate(() => (window as any).example.viewer.next());
    await page.clock.runFor(380);
    const back = () => page.evaluate(() => document.querySelector<HTMLElement>('.ff-page[aria-label="Page 6 of 16"]')!.style.transform.match(/-?[\d.e-]+/g)!.map(Number));
    await page.mouse.down();
    await page.clock.runFor(60);
    const a = await back();
    await page.clock.runFor(200);
    const z = await back();
    expect(Math.hypot(a[4]! - z[4]!, a[5]! - z[5]!)).toBeLessThan(1);
    // A tap lets it go on.
    await page.mouse.up();
    await page.clock.runFor(1000);
    await idle(page);
    expect((await state(page)).visible).toEqual([5, 6]);
  });

  test('the corner lifts next to the mouse and can be dragged from there', async ({ page }) => {
    await open(page);
    const b = await bookBox(page);
    await page.mouse.move(b.x + b.width - 60, b.y + 60);
    await page.mouse.move(b.x + b.width - 30, b.y + 30, { steps: 4 });
    await expect(page.locator('.ff-over')).toHaveCSS('visibility', 'visible');
    expect((await state(page)).log).toEqual([]);
    await page.mouse.move(b.x + b.width * 0.7, b.y + 300, { steps: 4 });
    await expect(page.locator('.ff-over')).toHaveCSS('visibility', 'hidden');
    await drag(page, [b.x + b.width - 20, b.y + 20], [b.x + 60, b.y + 80]);
    await idle(page);
    expect((await state(page)).visible).toEqual([1, 2]);
  });

  test('the lifted corner never covers a button', async ({ page }) => {
    await open(page, '?page=3');
    const b = await bookBox(page);
    const x = b.x + b.width - 40, y = b.y + b.height - 45;
    await page.mouse.move(x - 200, y);
    await page.mouse.move(x, y, { steps: 6 });
    await page.waitForTimeout(150);
    await expect(page.locator('.ff-over')).toHaveCSS('visibility', 'hidden');
    await page.mouse.click(x, y);
    await expect(page.locator('#order')).toHaveText('Order: 1');
  });

  test('dragging from a button does not press it; a shaky click does', async ({ page }) => {
    await open(page, '?page=3');
    const button = (await page.locator('.ff-page[aria-label="Page 5 of 16"] button').first().boundingBox())!;
    const x = button.x + button.width / 2, y = button.y + button.height / 2;
    await drag(page, [x, y], [x - 60, y], { pause: 10 });
    await page.waitForTimeout(100);
    await idle(page);
    await expect(page.locator('#order')).toHaveText('Order: 0');
    await drag(page, [x, y], [x + 2, y], { steps: 1 });
    await expect(page.locator('#order')).toHaveText('Order: 1');
  });

  test('right to left mirrors sides and arrows', async ({ page }) => {
    await open(page, '?dir=rtl&page=3');
    const place = (n: number) => page.locator(`.ff-page[aria-label="Page ${n} of 16"]`).boundingBox();
    expect((await place(4))!.x).toBeGreaterThan((await place(5))!.x);
    const b = await bookBox(page);
    await drag(page, [b.x + 12, b.y + 12], [b.x + b.width - 60, b.y + 50]);
    await idle(page);
    expect((await state(page)).visible).toEqual([5, 6]);
    await page.locator('.foliflip').focus();
    await page.keyboard.press('ArrowRight');
    await idle(page);
    expect((await state(page)).visible).toEqual([3, 4]);
  });

  test('without a cover, pages pair from the first one', async ({ page }) => {
    await open(page, '?cover=0');
    expect((await state(page)).visible).toEqual([0, 1]);
    await page.evaluate(() => (window as any).example.viewer.goTo(15, { animate: false }));
    expect((await state(page)).visible).toEqual([14, 15]);
  });

  test('keys typed in a field stay in the field', async ({ page }) => {
    await open(page, '?page=3');
    await page.evaluate(() => { const i = document.createElement('input'); i.value = 'abc'; i.id = 'field'; document.querySelector('.ff-page[aria-label="Page 4 of 16"] .ff-content')!.prepend(i); });
    await page.locator('#field').focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Home');
    await page.waitForTimeout(50);
    expect((await state(page)).log).toEqual([]);
  });

  test('focus moves to the book when its page is hidden', async ({ page }) => {
    await open(page, '?page=3');
    await page.locator('.ff-page[aria-label="Page 4 of 16"] button').first().focus();
    await page.keyboard.press('PageDown');
    await idle(page);
    await expect(page.locator('.foliflip')).toBeFocused();
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.ff-page:not(.ff-paper)')].filter((p) => !p.inert).map((p) => p.getAttribute('aria-label')))).toEqual(['Page 6 of 16', 'Page 7 of 16']);
  });
});

test.describe('one page, touch', () => {
  // Firefox cannot act as a phone.
  test.use({ hasTouch: true, isMobile: ({ browserName }, use) => use(browserName !== 'firefox'), viewport: PHONE });
  const W = 366;
  const corner = async (page: Page) => { const b = await bookBox(page); return { b, x: b.x + b.width - 12, y: b.y + b.height - 12 }; };

  test('the corner turns the page at any angle', async ({ page }) => {
    await open(page, '?page=3', PHONE);
    expect(await state(page)).toMatchObject({ visible: [3], mounted: 3 });
    const { b, x, y } = await corner(page);
    for (const [dx, dy, expected] of [[-280, -20, 4], [-260, -260, 5], [-215, -500, 6]] as const) {
      await swipe(page, [x, y], [x + dx, y + dy]);
      await idle(page);
      expect((await state(page)).visible, `${dx},${dy}`).toEqual([expected]);
    }
    await swipe(page, [b.x + 12, b.y + 12], [b.x + 260, b.y + 60]);
    await idle(page);
    expect((await state(page)).visible).toEqual([5]);
  });

  test('in the middle, a vertical move scrolls the page around', async ({ page }) => {
    await open(page, '?page=3', PHONE);
    await page.evaluate(() => { document.body.style.cssText += ';height:2000px;overflow:auto'; document.querySelector<HTMLElement>('#viewer')!.style.cssText = 'flex:none;height:600px'; });
    await page.waitForTimeout(100);
    const b = await bookBox(page);
    await swipe(page, [b.x + W / 2, b.y + 380], [b.x + W / 2 + 8, b.y + 120]);
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => Math.max(scrollY, document.body.scrollTop))).toBeGreaterThan(50);
    expect((await state(page)).log).toEqual([]);
  });

  test('taps, tremors and outward moves from a corner do not turn', async ({ page }) => {
    await open(page, '?page=3', PHONE);
    const { x, y } = await corner(page);
    for (const [dx, dy] of [[-9, 0], [6, -30], [10, 9], [-30, 0]] as const) {
      await swipe(page, [x - 12, y - 12], [x - 12 + dx, y - 12 + dy], { steps: 4, pause: 40 });
      await page.waitForTimeout(100);
      await idle(page);
      expect((await state(page)).visible, `${dx},${dy}`).toEqual([3]);
    }
  });

  test('a short fast flick turns', async ({ page }) => {
    await open(page, '?page=3', PHONE);
    const b = await bookBox(page);
    // Synthetic events with exact times: the test machine must not decide the speed.
    await page.evaluate(([x, y]) => {
      const el = document.querySelector('.ff-book')!;
      const t0 = performance.now();
      const fire = (type: string, dx: number, ms: number) => {
        const e = new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: x! + dx, clientY: y! });
        Object.defineProperty(e, 'timeStamp', { value: t0 + ms });
        el.dispatchEvent(e);
      };
      fire('pointerdown', 0, 0);
      for (let i = 1; i <= 6; i++) fire('pointermove', -20 * i, 10 * i);
      fire('pointerup', -120, 62);
    }, [b.x + W * 0.85, b.y + 250]);
    await idle(page);
    expect((await state(page)).visible).toEqual([4]);
  });

  test('swipes in a row turn one page each, without waiting for the sheet to land', async ({ page }) => {
    await open(page, '?page=3', PHONE);
    const b = await bookBox(page);
    const y = b.y + 250;
    await stopClock(page);
    for (let i = 0; i < 4; i++) {
      await swipe(page, [b.x + W * 0.8, y], [b.x + W * 0.35, y], { steps: 5, clock: true });
      await page.clock.runFor(110);
    }
    await page.clock.runFor(1000);
    await idle(page);
    expect((await state(page)).visible).toEqual([7]);
    // One forward and, with the sheet still in the air, one back.
    await swipe(page, [b.x + W * 0.8, y], [b.x + W * 0.35, y], { steps: 5, clock: true });
    await page.clock.runFor(110);
    await swipe(page, [b.x + W * 0.4, y], [b.x + W * 0.85, y], { steps: 5, clock: true });
    await page.clock.runFor(1000);
    await idle(page);
    expect((await state(page)).visible).toEqual([7]);
  });

  test('a sheet taken back at another height keeps its tilt', async ({ page }) => {
    await open(page, '?page=3', PHONE);
    const b = await bookBox(page);
    await stopClock(page);
    await page.evaluate(() => {
      const paper = document.querySelector<HTMLElement>('.ff-paper')!;
      const tilt: number[] = ((window as any).tilt = []);
      const look = () => {
        const [cos, sin] = paper.style.transform.match(/-?[\d.e-]+/g)?.map(Number) ?? [];
        if (paper.style.visibility === 'visible') tilt.push((Math.atan2(sin!, cos!) * 180) / Math.PI);
        requestAnimationFrame(look);
      };
      look();
      (window as any).example.viewer.next();
    });
    await page.clock.runFor(500);
    expect(await page.evaluate(() => Number(document.querySelector<HTMLElement>('.ff-paper')!.style.opacity || 1))).toBeLessThan(0.9);
    await swipe(page, [b.x + W * 0.3, b.y + b.height / 2], [b.x + W * 0.8, b.y + b.height / 2], { clock: true });
    await page.clock.runFor(1000);
    await idle(page);
    const tilt = await page.evaluate(() => (window as any).tilt as number[]);
    expect(tilt.length).toBeGreaterThan(20);
    // The button lifts the corner 18 degrees or so, always to the same side.
    expect(Math.min(...tilt)).toBeGreaterThan(-3);
    expect((await state(page)).visible).toEqual([3]);
  });

  test('what the app asks when a swipe lands the last sheet is not lost', async ({ page }) => {
    await open(page, '?page=14', PHONE);
    const b = await bookBox(page);
    await stopClock(page);
    await page.evaluate(() => { const { viewer } = (window as any).example; viewer.update({ onPageChange: ({ pageIndex }: { pageIndex: number }) => pageIndex === 15 && viewer.goTo(0) }); viewer.next(); });
    await page.clock.runFor(500);
    expect(await page.evaluate(() => Number(document.querySelector<HTMLElement>('.ff-paper')!.style.opacity || 1))).toBeLessThan(0.9);
    await swipe(page, [b.x + W * 0.8, b.y + 250], [b.x + W * 0.5, b.y + 250], { steps: 3, pause: 8, clock: true });
    await page.clock.runFor(1500);
    await expect.poll(async () => (await state(page)).visible).toEqual([0]);
  });

  test('going back, the page comes with the finger from anywhere', async ({ page }) => {
    await open(page, '?page=5', PHONE);
    const b = await bookBox(page);
    /** Right edge of the page that returns. */
    const edge = () => page.evaluate(() => Math.max(...document.querySelector<HTMLElement>('.ff-page[aria-label="Page 5 of 16"]')!.style.clipPath.match(/-?[\d.]+px/g)!.filter((_, i) => i % 2 === 0).map(parseFloat)));
    const a = await swipe(page, [b.x + W * 0.5, b.y + 250], [b.x + W * 0.5 + 60, b.y + 250], { release: false, pause: 30 });
    await page.waitForTimeout(250);
    // It does not jump to the finger: it advances what the finger advanced.
    expect(await edge()).toBeGreaterThan(35);
    expect(await edge()).toBeLessThan(62);
    await a.send('touchEnd');
    await idle(page);
    expect((await state(page)).visible, 'too short').toEqual([5]);
    // From the middle, from the right half and from the corner of the right.
    for (const [from, y, expected] of [[0.4, 250, 4], [0.6, 250, 3], [0.65, b.height - 20, 2]] as const) {
      await swipe(page, [b.x + W * from, b.y + y], [b.x + W * (from + 0.34), b.y + y + 6], { pause: 30 });
      await idle(page);
      expect((await state(page)).visible, `from ${from}`).toEqual([expected]);
    }
  });

  test('the sheet fades as it leaves, instead of waiting by the spine', async ({ page }) => {
    await open(page, '?page=3', PHONE);
    // With its own clock, so the test machine does not decide which frames are seen.
    await stopClock(page);
    await page.evaluate(() => (window as any).example.viewer.next());
    const seen: number[] = [];
    for (let i = 0; i < 60; i++) {
      await page.clock.runFor(16);
      const now = await page.evaluate(() => { const { visibility, opacity } = document.querySelector<HTMLElement>('.ff-paper')!.style; return visibility === 'visible' ? +opacity : null; });
      if (now !== null) seen.push(now);
    }
    expect((await state(page)).visible).toEqual([4]);
    expect(seen.length).toBeGreaterThan(30);
    expect(Math.max(...seen)).toBe(1);
    expect(seen.at(-1)).toBeLessThan(0.1);
  });

  test('a second finger or a cancelled touch gives the sheet back', async ({ page }) => {
    await open(page, '?page=3', PHONE);
    const { x, y } = await corner(page);
    const a = await swipe(page, [x, y], [x - 280, y - 40], { release: false });
    await a.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x - 280, y: y - 40, id: 0 }, { x: 100, y: 200, id: 1 }] });
    await a.send('touchEnd');
    await idle(page);
    const b = await swipe(page, [x, y], [x - 280, y - 40], { release: false });
    await b.send('touchCancel');
    await idle(page);
    const { visible, log } = await state(page);
    expect(visible).toEqual([3]);
    expect(log.filter((l) => l[0] === 'end').map((l) => l[2])).toEqual([false, false]);
  });

  test('rotating the phone keeps the page and does not lose a turn', async ({ page }) => {
    await open(page, '?page=4', PHONE);
    await page.setViewportSize({ width: 1100, height: 600 });
    await expect.poll(async () => (await state(page)).visible).toEqual([3, 4]);
    expect((await state(page)).index).toBe(4);
    await page.evaluate(() => (window as any).example.viewer.next());
    await page.setViewportSize(PHONE);
    await expect.poll(async () => (await state(page)).visible).toEqual([5]);
  });

  test('right to left turns with the left corner', async ({ page }) => {
    await open(page, '?page=3&dir=rtl', PHONE);
    const b = await bookBox(page);
    await swipe(page, [b.x + 12, b.y + 12], [b.x + 290, b.y + 40]);
    await idle(page);
    expect((await state(page)).visible).toEqual([4]);
  });

  test('tapToTurn turns by side and respects buttons', async ({ page }) => {
    await open(page, '?page=3&tap', PHONE);
    const b = await bookBox(page);
    await page.touchscreen.tap(b.x + b.width - 40, b.y + 30);
    await expect.poll(async () => (await state(page)).visible).toEqual([4]);
    await page.touchscreen.tap(b.x + 40, b.y + 30);
    await expect.poll(async () => (await state(page)).visible).toEqual([3]);
    await page.locator('.ff-page[aria-label="Page 4 of 16"] button').first().tap();
    await expect(page.locator('#order')).toHaveText('Order: 1');
    expect((await state(page)).visible).toEqual([3]);
  });
});

test.describe('life cycle', () => {
  test('300 pages mount 6 at most, also in long jumps', async ({ page }) => {
    await open(page, '?pages=300');
    await page.evaluate(() => {
      (window as any).most = 0;
      new MutationObserver(() => { (window as any).most = Math.max((window as any).most, document.querySelectorAll('.ff-page:not(.ff-paper)').length); }).observe(document.querySelector('.ff-book')!, { childList: true });
    });
    for (const target of [150, 151, 299, 10]) {
      await page.evaluate((t) => (window as any).example.viewer.goTo(t), target);
      await idle(page);
      expect((await state(page)).index).toBe(target);
    }
    expect(await page.evaluate(() => (window as any).most)).toBeLessThanOrEqual(6);
  });

  test('creating and destroying 100 books leaves nothing alive', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as any;
      w.live = 0;
      const add = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function (type: string, fn: any, o: any) {
        if (w.counting && typeof o === 'object' && o?.signal) { w.live++; add.call(o.signal, 'abort', () => w.live--, { once: true }); } else if (w.counting) w.loose = (w.loose ?? 0) + 1;
        return add.call(this, type, fn, o);
      };
      const request = window.requestAnimationFrame.bind(window);
      w.frames = 0;
      window.requestAnimationFrame = (fn) => { w.frames++; return request(fn); };
    });
    await open(page);
    const result = await page.evaluate(async () => {
      const w = window as any;
      w.example.viewer.destroy();
      const box = document.createElement('div');
      box.style.cssText = 'width:900px;height:500px';
      document.body.append(box);
      w.counting = true;
      const signals: AbortSignal[] = [];
      for (let i = 0; i < 100; i++) {
        const v = w.example.createFlipBook(box, { pageCount: 8, renderPage: (_: number, __: HTMLElement, c: any) => void signals.push(c.signal) });
        v.next();
        v.destroy();
        v.destroy();
        v.next();
      }
      w.counting = false;
      const before = w.frames;
      await new Promise((r) => setTimeout(r, 200));
      return { live: w.live, loose: w.loose ?? 0, frames: w.frames - before, children: box.childElementCount, aborted: signals.length > 0 && signals.every((s) => s.aborted) };
    });
    expect(result).toEqual({ live: 0, loose: 0, frames: 0, children: 0, aborted: true });
  });

  test('reduced motion replaces the turn with a short fade', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await page.evaluate(() => (window as any).example.viewer.next());
    expect((await state(page)).visible).toEqual([1, 2]);
  });

  test('without pages it writes no number, and never asks the app for one', async ({ page }) => {
    await open(page);
    const seen = await page.evaluate(() => {
      const box = document.body.appendChild(document.createElement('div'));
      box.style.cssText = 'width:900px;height:600px';
      const asked: number[][] = [];
      const pages = (n: number[], total: number) => (asked.push(n), `Página ${n[0]} de ${total}`);
      const viewer = (window as any).example.createFlipBook(box, { pageCount: 0, renderPage: () => {}, labels: { pages } });
      const status = box.querySelector('.ff-status')!;
      const seen = [status.textContent];
      viewer.update({ labels: { pages, next: 'Siguiente' } });
      viewer.update({ pageCount: 2 });
      seen.push(status.textContent);
      viewer.update({ pageCount: 0 });
      seen.push(status.textContent);
      viewer.destroy();
      box.remove();
      return { seen, empty: asked.filter((n) => !n.length).length };
    });
    expect(seen).toEqual({ seen: ['', 'Página 1 de 2', ''], empty: 0 });
  });

  test('update keeps the page; a failed page reports it and spares the rest', async ({ page }) => {
    await open(page, '?page=7');
    const result = await page.evaluate(async () => {
      const { viewer } = (window as any).example;
      const errors: number[] = [];
      viewer.update({ onError: (e: any) => errors.push(e.pageIndex), renderPage: (i: number, el: HTMLElement) => { if (i === 8) throw new Error('x'); el.textContent = `new ${i}`; } });
      const kept = viewer.pageIndex;
      await new Promise((r) => setTimeout(r, 0));
      viewer.update({ pageCount: 5 });
      return { kept, errors, clamped: viewer.pageIndex, text: document.querySelector('.ff-page[aria-label="Page 5 of 5"]')!.textContent };
    });
    expect(result).toEqual({ kept: 7, errors: [8], clamped: 4, text: 'new 4' });
  });

  test('the app can destroy the book from any event', async ({ page }) => {
    await open(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.evaluate(async () => {
      const w = window as any;
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;inset:0';
      document.body.append(box);
      for (const name of ['onTurnStart', 'onTurnEnd', 'onPageChange']) {
        const v = w.example.createFlipBook(box, { pageCount: 8, renderPage: () => {}, [name]: () => v.destroy() });
        v.next();
        v.next();
        await new Promise((r) => setTimeout(r, 50));
        if (box.childElementCount) throw new Error(name);
      }
    });
    expect(errors).toEqual([]);
  });

  test('at rest the visible pages have no transform', async ({ page }) => {
    await open(page);
    for (let i = 0; i < 2; i++) {
      const transforms = await page.evaluate(() => [document.querySelector<HTMLElement>('.ff-book')!, ...document.querySelectorAll<HTMLElement>('.ff-page:not(.ff-paper)')].map((e) => getComputedStyle(e).transform));
      expect(new Set(transforms)).toEqual(new Set(['none']));
      await page.evaluate(() => (window as any).example.viewer.next());
      await idle(page);
    }
  });
});

test.describe('awkward moments', () => {
  /** A second book, on top of the example, that logs its events. */
  const book = (page: Page, options = '{}') =>
    page.evaluate((source) => {
      const w = window as any;
      const box = document.createElement('div');
      box.id = 'box';
      box.style.cssText = 'position:fixed;inset:0;background:#ccc';
      document.body.append(box);
      w.log = [];
      const extra = (0, eval)(`(${source})`);
      w.v = w.example.createFlipBook(box, {
        pageCount: 16, renderPage: (i: number, el: HTMLElement) => { el.innerHTML = `<button>${i}</button>`; }, ...extra,
        onTurnStart: (e: any) => { w.log.push(['start', e.from, e.to]); extra.onTurnStart?.(e); },
        onTurnEnd: (e: any) => { w.log.push(['end', e.pageIndex, e.completed]); extra.onTurnEnd?.(e); },
        onPageChange: (e: any) => w.log.push(['page', e.pageIndex]),
      });
    }, options);
  const logged = (page: Page) => page.evaluate(() => (window as any).log as any[][]);
  const quiet = (page: Page) => page.waitForTimeout(1100);
  const visible = (page: Page) => page.evaluate(() => (window as any).v.visiblePages as number[]);
  const area = async (page: Page) => (await page.locator('#box .ff-book').boundingBox())!;

  test('a turn that starts while the mouse is down never opens a missing page', async ({ page }) => {
    for (const [start, action, dx] of [[7, 'goTo(0)', 200], [13, 'next()', -200]] as const) {
      await open(page, `?page=${start}`);
      const b = await bookBox(page);
      const x = b.x + b.width / 2, y = b.y + b.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.evaluate((a) => (0, eval)(`example.viewer.${a}`), action);
      await page.mouse.move(x + dx, y, { steps: 6 });
      await page.mouse.up();
      await idle(page);
      const s = await state(page);
      expect(s.visible.length).toBeGreaterThan(0);
      expect(s.visible).toContain(s.index);
    }
  });

  test('with tapToTurn, only real taps turn, and quick ones all count', async ({ page }) => {
    await open(page, '?tap');
    const b = await bookBox(page);
    const x = b.x + b.width * 0.6, y = b.y + b.height * 0.1;
    await drag(page, [x, y], [x + 200, y]);
    await drag(page, [x, y], [x, y + 200]);
    await page.waitForTimeout(100);
    expect((await state(page)).log).toEqual([]);
    for (let i = 0; i < 3; i++) {
      await page.mouse.click(b.x + b.width - 100, b.y + 110);
      await page.waitForTimeout(150);
    }
    await idle(page);
    expect((await state(page)).visible).toEqual([5, 6]);
  });

  test('the app can call update or goTo from onTurnStart', async ({ page }) => {
    await open(page);
    await book(page, '{ onTurnStart: () => v.update({ controls: false }) }');
    await page.evaluate(() => (window as any).v.next());
    await quiet(page);
    expect(await visible(page)).toEqual([1, 2]);

    await page.evaluate(() => { (window as any).v.destroy(); document.querySelector('#box')!.remove(); });
    await book(page, '{ initialPageIndex: 5, onTurnStart: (e) => e.to !== 11 && v.goTo(11) }');
    const b = await area(page);
    await drag(page, [b.x + b.width - 80, b.y + 300], [b.x + b.width - 160, b.y + 300], { release: false });
    await quiet(page);
    await page.mouse.up();
    await quiet(page);
    expect(await visible(page)).toEqual([11, 12]);
  });

  test('switching drag off while dragging is final', async ({ page }) => {
    await open(page);
    await book(page, '{ initialPageIndex: 5, onTurnStart: () => v.update({ drag: false }) }');
    const b = await area(page);
    await drag(page, [b.x + b.width - 80, b.y + 300], [b.x + 80, b.y + 300], { pause: 8 });
    await quiet(page);
    expect(await logged(page)).toEqual([['start', 5, 7], ['end', 5, false]]);
  });

  test('autoplay chained to onTurnEnd survives goTo and a resize', async ({ page }) => {
    await open(page);
    await book(page, '{ initialPageIndex: 3, onTurnEnd: () => { if (log.length < 12) v.next(); } }');
    // Both from the page, one frame apart: the first sheet is always in the air.
    await page.evaluate(() => new Promise<void>((done) => { const { v } = window as any; v.next(); requestAnimationFrame(() => { v.goTo(0); done(); }); }));
    await page.waitForTimeout(200);
    await page.setViewportSize({ width: 1000, height: 700 });
    // The last turn starts at the twelfth event, and a slow machine takes its time to end it.
    await page.waitForFunction(() => {
      const { log } = window as any;
      const count = (type: string) => log.filter((l: any[]) => l[0] === type).length;
      return log.length >= 12 && count('start') === count('end');
    });
    await quiet(page);
    const log = await logged(page);
    expect(log.filter((l) => l[0] === 'start').length).toBe(log.filter((l) => l[0] === 'end').length);
    expect(log.filter((l) => l[0] === 'end').slice(0, 3).map((l) => l[1])).toEqual([5, 0, 1]);
  });

  test('what a newer turn replaced does not come back on a resize', async ({ page }) => {
    await open(page);
    await book(page, '{ initialPageIndex: 3, onTurnEnd: () => { if (log.length < 3) v.goTo(11, { animate: false }); } }');
    await page.evaluate(() => { const { v } = window as any; v.next(); v.goTo(7, { animate: false }); });
    expect(await visible(page)).toEqual([7, 8]);
    await page.setViewportSize({ width: 1000, height: 700 });
    await quiet(page);
    expect(await visible(page)).toEqual([7, 8]);
  });

  test('the lifted corner comes down when the mouse is released outside', async ({ page }) => {
    await open(page, '?page=3');
    const b = await bookBox(page);
    await page.mouse.move(b.x + b.width - 30, b.y + 30);
    await page.mouse.move(b.x + b.width - 30, b.y + 3, { steps: 3 });
    await expect(page.locator('.ff-over')).toHaveCSS('visibility', 'visible');
    await page.mouse.down();
    await page.mouse.move(b.x + b.width - 30, b.y - 3);
    await page.mouse.up();
    await page.mouse.move(b.x + b.width - 30, 5);
    await expect(page.locator('.ff-over')).toHaveCSS('visibility', 'hidden');
  });

  test('the finger decides on the cover too, however late the paper is', async ({ page }) => {
    for (const wait of [0, 400]) {
      await open(page);
      const b = await bookBox(page);
      await page.evaluate(async ([right, width, y, ms]) => {
        const el = document.querySelector('.ff-book')!;
        const t0 = performance.now();
        const fire = (type: string, x: number, at: number) => {
          const e = new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: x, clientY: y! });
          Object.defineProperty(e, 'timeStamp', { value: t0 + at });
          el.dispatchEvent(e);
        };
        fire('pointerdown', right! - 10, 0);
        fire('pointermove', right! - 60, 50);
        fire('pointermove', right! - width! * 0.9, 100);
        await new Promise((r) => setTimeout(r, ms));
        fire('pointerup', right! - width! * 0.9, 600);
      }, [b.x + b.width, b.width / 2, b.y + 20, wait]);
      await idle(page);
      expect((await state(page)).visible, `after ${wait} ms`).toEqual([1, 2]);
    }
  });

  test('works inside a scaled element, and nothing inside can scroll the book away', async ({ page }) => {
    await open(page);
    await book(page, '{ initialPageIndex: 5, renderPage: (i, el) => { el.innerHTML = `<div id="a${i}" style="margin-top:600px;visibility:visible">${i}</div>`; } }');
    await page.evaluate(() => { document.querySelector<HTMLElement>('#box')!.style.transform = 'scale(.5)'; document.querySelector('#a5')!.scrollIntoView(); });
    await page.waitForTimeout(50);
    expect(await page.evaluate(() => document.querySelector('#box .ff-stage')!.scrollTop)).toBe(0);
    const b = await area(page);
    await drag(page, [b.x + 6, b.y + 6], [b.x + b.width * 0.7, b.y + 30]);
    await expect.poll(() => visible(page)).toEqual([3, 4]);
    // A neighbour that is mounted but hidden stays out of sight.
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('#a1')!.closest('.ff-page')!).clipPath)).toBe('inset(50%)');
  });

  test('update keeps the focus, and nested updates both apply', async ({ page }) => {
    await open(page);
    await book(page, '{ initialPageIndex: 5, onTurnEnd: () => v.update({ direction: "rtl" }) }');
    await page.locator('#box .ff-content button', { hasText: /^5$/ }).focus();
    await page.evaluate(() => (window as any).v.update({ renderPage: () => {} }));
    await expect(page.locator('#box .foliflip')).toBeFocused();
    await page.locator('#box .ff-button').last().focus();
    await page.evaluate(() => { const { v } = window as any; v.next(); v.update({ controls: false }); });
    await expect(page.locator('#box .foliflip')).toBeFocused();
    expect(await page.evaluate(() => [document.querySelector<HTMLElement>('#box .ff-controls')!.dir, document.querySelector('#box .foliflip')!.classList.contains('ff-bare')])).toEqual(['rtl', true]);
  });

  test('a book created hidden reports the pages asked for', async ({ page }) => {
    await open(page);
    await page.addStyleTag({ content: '#box{display:none}' });
    await book(page, '{ labels: { next: undefined, pages: undefined } }');
    await page.evaluate(() => (window as any).v.goTo(5));
    expect(await logged(page)).toEqual([['page', 5]]);
  });

  test('a strict Trusted Types policy does not break it', async ({ page }) => {
    await page.route('**/tt', (r) => r.fulfill({ contentType: 'text/html', headers: { 'content-security-policy': "require-trusted-types-for 'script'" }, body: '<!doctype html><div id="x" style="height:400px"></div>' }));
    await page.goto('/tt');
    expect(await page.evaluate(async () => {
      const { createFlipBook } = await import('/dist/foliflip.min.js' as string);
      createFlipBook(document.querySelector('#x'), { pageCount: 3, renderPage: () => {} });
      return document.querySelectorAll('.ff-button svg path').length;
    })).toBe(2);
  });

  test('buttons keep their size in a narrow box', async ({ page }) => {
    await open(page);
    await page.addStyleTag({ content: '#box{width:240px;right:auto!important}' });
    await book(page);
    for (const b of await page.locator('#box .ff-button').all()) {
      const r = (await b.boundingBox())!;
      expect(r.width).toBeCloseTo(44, 3);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(240);
    }
  });
});
