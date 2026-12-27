import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { linksPdf } from '../packages/pdf/test/links-pdf.ts';

test.use({ baseURL: 'http://localhost:4330' });

let errors: string[];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
});
test.afterEach(() => expect(errors).toEqual([]));

const turn = async (page: Page, n: number) => {
  await page.locator('[data-turn="1"]').click();
  await expect(page.locator('.turner output')).toHaveText(`${n} / 4`);
  await expect(page.locator('.ff-turning')).toHaveCount(0);
};

test('the opening is a book: what is typed on a sheet stays on it', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const [frame, book] = await Promise.all(['.frame', '.ff-book'].map((s) => page.locator(s).first().boundingBox()));
  expect(Math.abs(frame!.width - book!.width) + Math.abs(frame!.height - book!.height)).toBeLessThan(3);
  await turn(page, 2);
  await page.getByLabel('Your text').fill('Mine');
  await page.getByLabel('Sky').check();
  for (const n of [3, 4]) await turn(page, n);
  await page.getByRole('button', { name: 'Back to the first sheet' }).click();
  await expect(page.locator('.turner output')).toHaveText('1 / 4');
  await expect(page.locator('.ff-turning')).toHaveCount(0);
  await turn(page, 2);
  await expect(page.getByLabel('Your text')).toHaveValue('Mine');
  await expect(page.locator('.sheet.two')).toHaveClass(/sky/);
});

test('the catalogue takes an order', async ({ page }) => {
  await page.goto('/es/');
  await page.locator('#shop').scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'Agregar Arroz extra, S/ 21.90' }).click();
  await expect(page.locator('.said')).toBeVisible();
  await page.getByRole('button', { name: 'Agregar Lenteja bebé, S/ 5.50' }).click();
  await expect(page.locator('.sum')).toContainText('S/ 27.40');
  await page.getByRole('button', { name: 'Vaciarlo' }).click();
  await expect(page.locator('.order li')).toHaveCount(0);
  await expect(page.locator('.said')).toBeEmpty();
});

test('the weights are the ones of the README', async ({ page }) => {
  const readme = readFileSync('README.md', 'utf8');
  const web = /\| ([\d.]+) kB, zoom ([\d.]+),/.exec(readme)!;
  await page.goto('/');
  for (const [name, weight] of [
    ['viewer', web[1]],
    ['zoom', web[2]],
    ['react', /React component.*\| ([\d.]+) kB/.exec(readme)![1]],
    ['pdf', /Opens a PDF.*\| ([\d.]+) kB/.exec(readme)![1]],
  ])
    await expect(page.locator(`li.${name} b`)).toHaveText(`${weight} kB`);
  await expect(page.locator('meta[name=description]')).toHaveAttribute('content', new RegExp(` ${web[1]} kB`));
});

test('a PDF opens and nothing is sent', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (r) => (r.method() !== 'GET' || !/^(blob:|data:|http:\/\/localhost:4330)/.test(r.url())) && sent.push(`${r.method()} ${r.url()}`));
  await page.goto('/demo/');
  // The sharp image: the small one hides when it arrives.
  await expect(page.locator('.ff-page img[srcset]').first()).toBeVisible();
  await page.locator('#file').setInputFiles('packages/pdf/test/sample.pdf');
  await expect(page.locator('#message')).toContainText('It has not left your device', { timeout: 15000 });
  await expect(page.locator('.ff-page:not([inert]) .ff-content > img').first()).toBeVisible({ timeout: 15000 });
  expect(sent).toEqual([]);
});

test('the links of a PDF work in the demo', async ({ page, context }) => {
  await context.route('https://shop.test/**', (route) => route.fulfill({ contentType: 'text/html', body: 'Shop' }));
  await page.goto('/es/demo/');
  await page.locator('#file').setInputFiles({ name: 'links.pdf', mimeType: 'application/pdf', buffer: Buffer.from(linksPdf()) });
  const [shop] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: 'The shop' }).click({ timeout: 15000 })]);
  await expect(shop).toHaveURL('https://shop.test/rice?a=1');
  await page.getByRole('button', { name: 'Chapter one' }).click();
  await expect(page.getByRole('group', { name: 'Página 3 de 7' })).toBeVisible();
});

test('without JavaScript the pages can be read', async ({ browser }) => {
  const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await page.goto('http://localhost:4330/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  for (const id of ['html', 'book', 'react', 'pdf']) await expect(page.locator(`#code-${id}`)).toBeVisible();
});

for (const path of ['/', '/es/', '/demo/', '/es/demo/', '/docs/', '/docs/options/', '/docs/es/empezar/']) {
  for (const width of [320, 1280]) {
    test(`${path} at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 720 });
      await page.goto(path);
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
    });
  }
}

for (const [width, height] of [[568, 320], [667, 331], [740, 360], [320, 568], [360, 560], [375, 667], [1280, 585], [1366, 650], [768, 1024]] as const) {
  test(`the sheets fit, with the corner in view, at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const path of ['/', '/es/']) {
      await page.goto(path);
      for (const n of [1, 2, 3, 4]) {
        if (n > 1) await turn(page, n);
        const problem = await page.evaluate(() => {
          const bar = document.querySelector('.turner')!.getBoundingClientRect();
          const out = document.querySelector('.frame')!.getBoundingClientRect();
          if (out.bottom > innerHeight + 1) return `the sheet ends at ${out.bottom}`;
          for (const el of document.querySelectorAll('#sheets .ff-page:not([inert]) :is(h1, h2, p, a, button, label, input[type=text])')) {
            const r = el.getBoundingClientRect();
            if (r.bottom > out.bottom || r.right > out.right + 1) return `out of the sheet: ${el.textContent}`;
            if (r.bottom > bar.top && r.top < bar.bottom && r.left < bar.right && r.right > bar.left) return `under the buttons: ${el.textContent}`;
          }
          const photo = document.querySelector('#sheets .ff-page:not([inert]) .three img')?.getBoundingClientRect();
          if (photo && (Math.abs(photo.top - out.top) > 1 || Math.abs(photo.width - out.width) > 1)) return `the photo starts at ${photo.top}`;
          return undefined;
        });
        expect(problem, `${path} sheet ${n}`).toBeUndefined();
      }
    }
  });
}
