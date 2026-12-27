import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const root = fileURLToPath(new URL('../packages/', import.meta.url));
const types: Record<string, string> = { mjs: 'text/javascript', js: 'text/javascript', wasm: 'application/wasm', pdf: 'application/pdf' };

const book = {
  format: 1,
  title: 'Tools of the season',
  lang: 'en',
  pages: Array.from({ length: 6 }, (_, i) => ({
    id: `p${i + 1}`, width: 1000, height: 1400, alt: `Picture ${i + 1}`, text: `Words of page ${i + 1}`,
    images: [320, 1080, 2160].map((width) => ({ width, src: `img/${width}.svg`, ...(width === 2160 && { use: 'zoom' }) })),
    hotspots: [
      { id: 'a', x: 0.1, y: 0.1, w: 0.4, h: 0.1, label: `Add product ${i + 1}`, data: {} },
      { id: 'b', x: 0.1, y: 0.3, w: 0.4, h: 0.1, label: 'Go to the last page', href: '#p6' },
      { id: 'c', x: 0.1, y: 0.5, w: 0.4, h: 0.1, label: 'See in the shop', href: 'shop' },
    ],
  })),
};

async function open(page: Page, kind: 'book' | 'html' | 'pdf', options = '{}', viewport = { width: 390, height: 780 }) {
  await page.setViewportSize(viewport);
  await page.route('**/fixture/**', (route) => {
    const path = new URL(route.request().url()).pathname.slice('/fixture/'.length);
    if (!path)
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="en"><title>Catalogue</title><link rel="stylesheet" href="/dist/style.css"><style>body{margin:0}main{height:100vh}</style><main id="v"></main></html>' });
    if (path.endsWith('.svg')) return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1400"><rect width="100%" height="100%" fill="#cde"/></svg>' });
    const file = path.startsWith('pdfjs/') ? `pdf/node_modules/pdfjs-dist/${path.slice(6)}` : path === 'pdf.js' ? 'pdf/dist-test/pdf.min.js' : `pdf/test/${path}`;
    return route.fulfill({ contentType: types[path.split('.').pop()!] ?? 'application/octet-stream', body: readFileSync(root + file) });
  });
  await page.goto('/fixture/');
  await page.evaluate(
    async ([kind, options, book]) => {
      const { createFlipBook } = await import('/dist/foliflip.min.js' as string);
      const { hotspots } = await import('/dist/hotspots.min.js' as string);
      const { zoom } = await import('/dist/zoom.min.js' as string);
      let pages: object = { book };
      if (kind === 'html') pages = { pageCount: 6, renderPage: (i: number, el: HTMLElement) => void (el.innerHTML = `<h2>Chapter ${i + 1}</h2><button>Buy ${i + 1}</button>`) };
      if (kind === 'pdf') {
        const { openPdf } = await import('/fixture/pdf.js' as string);
        const build = '/fixture/pdfjs/legacy/build/';
        const pdf = await openPdf('/fixture/sample.pdf', { pdfjs: await import(`${build}pdf.min.mjs`), workerSrc: `${build}pdf.worker.min.mjs`, rendererSrc: `${build}pdf.renderer.min.mjs`, assetsUrl: '/fixture/pdfjs' });
        pages = pdf.source;
      }
      (window as any).viewer = createFlipBook(document.getElementById('v')!, { ...pages, plugins: [zoom(), hotspots()], motion: 'reduced', ...new Function(`return ${options}`)() });
    },
    [kind, options, book] as const,
  );
  if (kind === 'book') await page.waitForFunction(() => !document.querySelector('.ff-loading'));
  if (kind === 'pdf') await expect(page.locator('.ff-page:not([inert]) .ff-content > img')).toBeVisible();
}
const check = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target.join(' '))])).toEqual([]);
};

for (const kind of ['book', 'html', 'pdf'] as const)
  test(`axe finds nothing in a viewer with ${kind}`, async ({ page }) => {
    await open(page, kind);
    await check(page);
    await page.getByRole('button', { name: 'Next page' }).click();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await check(page);
  });

test('axe finds nothing in two pages, right to left and without buttons', async ({ page }) => {
  await open(page, 'book', "{ direction: 'rtl', controls: false, initialPageIndex: 2 }", { width: 1200, height: 800 });
  await check(page);
});

test('axe finds nothing in pages that failed', async ({ page }) => {
  await open(page, 'book', '{ initialPageIndex: 1 }', { width: 1200, height: 800 });
  await page.route('**/*.svg', (route) => route.abort());
  // Other addresses: Firefox does not ask again for the pictures that it already has.
  const lost = { ...book, pages: book.pages.map((p) => ({ ...p, images: p.images.map((image) => ({ ...image, src: `lost/${image.src}` })) })) };
  await page.evaluate((book) => (window as any).viewer.update({ book, onError() {} }), lost);
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(2);
  // The number is seen a little later.
  await expect(page.locator('.ff-page:not([inert]) > .ff-number').first()).toHaveCSS('opacity', '0.7');
  await check(page);
});

test('axe finds nothing while the sheet is in the air', async ({ page }) => {
  await open(page, 'book', "{ motion: 'full' }");
  await page.mouse.move(370, 400);
  await page.mouse.down();
  await page.mouse.move(200, 400, { steps: 5 });
  await expect(page.locator('.ff-turning')).toHaveCount(1);
  await check(page);
  await page.mouse.up();
});

test('a screen reader finds only the open page, and hears its number', async ({ page }) => {
  await open(page, 'book');
  const tree = (n: number) => `
    - region "Tools of the season":
      - /children: deep-equal
      - group "Page ${n} of 6":
        - img "Picture ${n}"
        - paragraph: Words of page ${n}
        - button "Add product ${n}"
        - button "Go to the last page"
        - link "See in the shop"
      - button "Zoom out" [disabled]
      - button "Previous page"${n === 1 ? ' [disabled]' : ''}
      - status: Page ${n} of 6
      - button "Next page"
      - button "Zoom in"`;
  await expect(page.locator('main')).toMatchAriaSnapshot(tree(1));
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.locator('main')).toMatchAriaSnapshot(tree(2));
  await expect(page.getByRole('group')).toHaveCount(1);
});

test('the keyboard reaches everything and the focus is never lost', async ({ page }) => {
  await open(page, 'book');
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  const seen: (string | null | undefined)[] = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    seen.push(await focused());
  }
  expect(seen).toEqual(['Tools of the season', 'Add product 1', 'Go to the last page', 'See in the shop', 'Zoom out', 'Previous page', 'Next page', 'Zoom in']);
  // And it lets go: the next Tab leaves the viewer.
  await page.evaluate(() => document.body.append(Object.assign(document.createElement('button'), { ariaLabel: 'after' })));
  await page.keyboard.press('Tab');
  expect(await focused()).toBe('after');
  await page.getByRole('button', { name: 'Go to the last page' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.ff-status')).toHaveText('Page 6 of 6');
  // The page of that button is hidden now.
  expect(await focused()).toBe('Tools of the season');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.ff-status')).toHaveText('Page 5 of 6');
});

test('what has the focus stays in sight while it is enlarged', async ({ page }) => {
  await open(page, 'book');
  const button = page.getByRole('button', { name: 'Add product 1' });
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  for (let i = 0; i < 3; i++) await page.keyboard.press('+');
  const at = (await button.boundingBox())!;
  expect(at.width).toBeGreaterThan(400);
  const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
  expect(x > 0 && x < 390 && y > 0 && y < 720).toBe(true);
});

test('a PDF is read by its words, also after it is drawn again', async ({ page }) => {
  await open(page, 'pdf');
  await expect(page.getByRole('group', { name: 'Page 1 of 6' }).getByText('One')).toHaveCount(1);
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByRole('group', { name: 'Page 2 of 6' }).getByText('Wide')).toHaveCount(1);
  const old = await page.locator('.ff-page:not([inert]) .ff-content > img').elementHandle();
  await page.setViewportSize({ width: 680, height: 1100 });
  await page.waitForFunction((img) => !img!.isConnected, old);
  await expect(page.getByRole('group').locator('p')).toHaveText('Wide');
});
