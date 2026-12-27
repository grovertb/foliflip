import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { linksPdf } from '../packages/pdf/test/links-pdf.ts';

const out = fileURLToPath(new URL('../packages/react/dist-test/', import.meta.url));

async function open(page: Page, app: string, { server = false } = {}) {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  const html = server ? (await import(pathToFileURL(out + 'server.js').href)).html(app) : '';
  await page.route('**/react/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('.js')) return route.fulfill({ contentType: 'text/javascript', body: readFileSync(out + 'client.js') });
    if (path.endsWith('.svg')) return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1400"/>' });
    return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><link rel="icon" href="data:,"><link rel="stylesheet" href="/dist/style.css"><div id="app" data-app="${app}">${html}</div><script type="module" src="/react/client.js"></script>`,
    });
  });
  await page.goto('/react/');
  return errors;
}
const visible = (page: Page, name: string) => page.locator('.ff-page').getByText(name, { exact: true });

test('components are pages: state, context and changes without starting over', async ({ page }) => {
  const errors = await open(page, 'Live');
  await expect(visible(page, 'Page 1, S/ 4')).toBeVisible();
  await page.getByRole('button', { name: 'Go to 6' }).click();
  await expect(visible(page, 'Page 6, S/ 4')).toBeVisible();
  await expect(page.locator('.ff-turning')).toHaveCount(0);
  await expect(page.locator('#events')).toHaveText('4:5');
  await page.getByRole('button', { name: 'Add 6: 0' }).click();
  await page.getByRole('button', { name: 'Raise' }).click();
  await page.getByRole('button', { name: 'Rename' }).click();
  // Same page, same state, new content.
  await expect(visible(page, 'Sheet 6, S/ 5')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add 6: 1' })).toBeVisible();
  // The callback is the one of the last render.
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.locator('#events')).toHaveText('4:5 5:7');
  expect(await page.locator('.ff-page:not(.ff-paper)').count()).toBeLessThanOrEqual(6);
  await page.getByRole('button', { name: 'Toggle' }).click();
  await expect(page.locator('.foliflip')).toHaveCount(0);
  await page.getByRole('button', { name: 'Toggle' }).click();
  await expect(visible(page, 'Sheet 1, S/ 5')).toBeVisible();
  await expect(page.locator('.foliflip')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('opens a JSON book, with its hotspots, and changes it in place', async ({ page }) => {
  const errors = await open(page, 'Json');
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.locator('.ff-turning')).toHaveCount(0);
  await page.getByRole('button', { name: 'Product 3' }).click();
  await expect(page.locator('#tapped')).toHaveText('a 2');
  await page.getByRole('button', { name: 'Change' }).click();
  await expect(page.getByRole('img', { name: 'Photo 3' })).toBeVisible();
  await expect(page.locator('.foliflip')).toHaveCount(1);
  expect(errors).toEqual([]);
});

for (const app of ['Live', 'Json'] as const)
  test(`${app}: the server sends every page, and hydration takes over cleanly`, async ({ page }) => {
    const errors = await open(page, app, { server: true });
    await expect(page.locator('.foliflip')).toHaveCount(1);
    await expect(app === 'Json' ? page.getByRole('img', { name: 'Picture 1' }) : visible(page, 'Page 1, S/ 4')).toBeVisible();
    expect(errors).toEqual([]);
  });

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('all the pages can be read, in order and with their proportion', async ({ page }) => {
    await open(page, 'Json', { server: true });
    const images = page.getByRole('img');
    await expect(images).toHaveCount(5);
    for (let i = 0; i < 5; i++) await expect(images.nth(i)).toHaveAttribute('alt', `Picture ${i + 1}`);
    await expect(page.getByRole('link', { name: 'Shop 5' })).toHaveAttribute('href', '/react/img/shop/5');
    const box = (await images.first().boundingBox())!;
    expect(box.width / box.height).toBeCloseTo(1000 / 1400, 2);
    expect(box.height).toBeLessThanOrEqual(601);
    await images.last().scrollIntoViewIfNeeded();
    await expect(images.last()).toBeInViewport();
  });
});

test('fewer pages than the open one: goes to the last, and never asks for missing pages', async ({ page }) => {
  const errors = await open(page, 'Shrink');
  await expect(visible(page, 'Item 9')).toBeVisible();
  await page.getByRole('button', { name: 'Shrink' }).click();
  await expect(visible(page, 'Item 3')).toBeVisible();
  await expect(page.locator('.ff-status')).toHaveText('Page 3 of 3');
  expect(errors).toEqual([]);
});

test('a page that suspends does not hide the book or stop the turn', async ({ page }) => {
  const errors = await open(page, 'Waiting');
  await page.getByRole('button', { name: 'Count 1: 0' }).click();
  const viewer = await page.locator('.foliflip').elementHandle();
  await page.getByRole('button', { name: 'Go to 6' }).click();
  await expect(page.getByText('Data 6')).toBeVisible();
  await expect(page.locator('.ff-status')).toHaveText('Page 6 of 8');
  // Still the same viewer.
  expect(await viewer!.evaluate((el) => el.isConnected)).toBe(true);
  expect(errors).toEqual([]);
});

test('the book can arrive later', async ({ page }) => {
  const errors = await open(page, 'Late', { server: true });
  await page.getByRole('button', { name: 'Load' }).click();
  await expect(page.getByRole('region', { name: 'Late' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('hydrating 300 pages only starts the ones that are mounted, and goTo is not lost', async ({ page }) => {
  const errors = await open(page, 'Restore', { server: true });
  await expect(page.locator('.ff-status')).toHaveText('Page 5 of 300');
  await expect(visible(page, 'Page 5')).toBeVisible();
  expect(await page.evaluate(() => (window as { effects?: number }).effects)).toBeLessThanOrEqual(12);
  expect(errors).toEqual([]);
});

test('pages keep their state while Activity hides the book', async ({ page }) => {
  const errors = await open(page, 'Hidden');
  await page.getByRole('button', { name: 'Count 1: 0' }).click();
  await page.getByRole('button', { name: 'Toggle' }).click();
  await expect(page.getByRole('button', { name: 'Count 1: 1' })).toBeHidden();
  await page.getByRole('button', { name: 'Toggle' }).click();
  await expect(page.getByRole('button', { name: 'Count 1: 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByRole('button', { name: 'Count 2: 0' })).toBeVisible();
  await expect(page.locator('.foliflip')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('hidden in the middle of a turn, the book comes back on the page asked for', async ({ page }) => {
  const errors = await open(page, 'Interrupted');
  await expect(visible(page, 'Page 1 has its width')).toBeVisible();
  await page.getByRole('button', { name: 'Go and hide' }).click();
  await expect(page.locator('.foliflip')).toHaveCount(0);
  await page.getByRole('button', { name: 'Toggle' }).click();
  await expect(visible(page, 'Page 6 has its width')).toBeVisible();
  await expect(page.locator('#told')).toHaveText('5');
  await page.getByRole('button', { name: 'Toggle' }).click();
  await page.getByRole('button', { name: 'Shrink' }).click();
  await page.getByRole('button', { name: 'Toggle' }).click();
  await expect(visible(page, 'Page 3 has its width')).toBeVisible();
  await expect(page.locator('#told')).toHaveText('2');
  await expect(page.getByText('lost its width')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('next() before hydration ends turns a whole pair, and the app is told', async ({ page }) => {
  const errors = await open(page, 'Early', { server: true });
  // StrictMode runs the effect twice: two pairs.
  await expect(page.locator('.ff-status')).toHaveText('Pages 6 and 7 of 12');
  await expect(page.locator('#told')).toHaveText('5');
  expect(errors).toEqual([]);
});

test('a page turns to another one with goTo, and the ref says what is open', async ({ page }) => {
  const errors = await open(page, 'Links', { server: true });
  await expect(page.locator('.foliflip')).toHaveCount(1);
  await page.getByRole('button', { name: 'To page 4' }).click();
  await expect(page.locator('.ff-status')).toHaveText('Pages 4 and 5 of 8');
  await page.getByRole('button', { name: 'What is open' }).click();
  await expect(page.locator('#open')).toHaveText('3: 3,4');
  expect(errors).toEqual([]);
});

test('takes pages drawn by others, such as a PDF, and changes them', async ({ page }) => {
  const errors = await open(page, 'Source');
  await expect(page.locator('.foliflip')).toHaveCount(0);
  await page.getByRole('button', { name: 'First file' }).click();
  await expect(visible(page, 'First 1')).toBeVisible();
  await page.getByRole('button', { name: 'Second file' }).click();
  await expect(visible(page, 'Second 1')).toBeVisible();
  await expect(page.locator('.ff-status')).toHaveText('Page 1 of 2');
  await expect(page.locator('.foliflip')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test.describe('a PDF', () => {
  const pdf = fileURLToPath(new URL('../packages/pdf/', import.meta.url));
  /** Waits for the file and the words of its page, that go before the links. */
  const start = async (page: Page) => {
    await page.route('**/pdf/**', (route) => {
      const path = new URL(route.request().url()).pathname.slice('/pdf/'.length);
      const js = { contentType: 'text/javascript' };
      if (path === 'links.pdf') return route.fulfill({ body: linksPdf() });
      if (path === 'other.pdf') return route.fulfill({ body: linksPdf().replaceAll('shop.test', 'cafe.test').replaceAll('Chapter one', 'Coffee menu') });
      if (path === 'pdf.js') return route.fulfill({ ...js, body: readFileSync(pdf + 'dist-test/pdf.min.js') });
      try {
        const body = readFileSync(pdf + (path === 'sample.pdf' ? 'test/sample.pdf' : `node_modules/pdfjs-dist/${path}`));
        return route.fulfill({ ...(path.endsWith('.mjs') && js), body });
      } catch {
        return route.fulfill({ status: 404 });
      }
    });
    await page.addInitScript(() => {
      (window as any).openPdf = async (name: string, signal: AbortSignal) => {
        const build = '/pdf/legacy/build/';
        const { openPdf } = await import('/pdf/pdf.js' as string);
        const pdfjs = await import(`${build}pdf.min.mjs`);
        return openPdf(`/pdf/${name}`, { pdfjs, signal, linkTarget: '_blank', workerSrc: `${build}pdf.worker.min.mjs`, rendererSrc: `${build}pdf.renderer.min.mjs`, assetsUrl: '/pdf/' });
      };
    });
    return open(page, 'Pdf');
  };
  const status = (page: Page) => page.locator('.ff-status');

  test('its links turn the page or open a tab, inside React', async ({ page, context }) => {
    await context.route('https://shop.test/**', (route) => route.fulfill({ contentType: 'text/html', body: 'Shop' }));
    const errors = await start(page);
    const [shop] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: 'The shop' }).click()]);
    await expect(shop).toHaveURL('https://shop.test/rice?a=1');
    await expect(status(page)).toHaveText('Page 1 of 7');
    await page.getByRole('button', { name: 'Chapter two' }).click();
    await expect(status(page)).toHaveText('Page 5 of 7');
    // And back, with the one of that page.
    await page.getByRole('button', { name: '#1' }).press('Enter');
    await expect(status(page)).toHaveText('Page 1 of 7');
    expect(errors).toEqual([]);
  });

  test('another file in the same viewer leaves no link of the one before', async ({ page }) => {
    const errors = await start(page);
    await expect(page.getByRole('link', { name: 'The shop' })).toBeVisible();
    const viewer = await page.locator('.foliflip').elementHandle();
    await page.getByRole('button', { name: 'Without links' }).click();
    await expect(status(page)).toHaveText('Page 1 of 6');
    await expect(page.locator('.ff-page:not([inert]) .ff-content > img')).toBeVisible();
    await expect(page.locator('.ff-page:not([inert]) .ff-text')).toHaveCount(1);
    await expect(page.locator('.ff-hotspot')).toHaveCount(0);
    await page.getByRole('button', { name: 'With others' }).click();
    await expect(page.locator('a[href="https://cafe.test/rice?a=1"]')).toBeVisible();
    await expect(page.locator('a[href*="shop.test"]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Coffee menu' }).click();
    await expect(status(page)).toHaveText('Page 3 of 7');
    // Still the same viewer.
    expect(await viewer!.evaluate((el) => el.isConnected)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('changed many times in a row, only the last file stays, with no error', async ({ page }) => {
    const errors = await start(page);
    await expect(page.getByRole('link', { name: 'The shop' })).toBeVisible();
    // Some are still opening, or reading their links, when the next one is chosen.
    for (let i = 0; i < 6; i++) await page.getByRole('button', { name: i % 2 ? 'With links' : 'With others' }).click();
    await page.getByRole('button', { name: 'Without links' }).click();
    await expect(status(page)).toHaveText('Page 1 of 6');
    await expect(page.locator('.ff-page:not([inert]) .ff-text')).toHaveCount(1);
    await expect(page.locator('.ff-hotspot')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
