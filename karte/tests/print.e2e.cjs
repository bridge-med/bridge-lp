// node karte/tests/print.e2e.cjs — 画面でめくっていない行が紙で欠けないこと・横にはみ出さないこと
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const NAME = process.env.BROWSER || 'chromium';   // chromium / firefox / webkit
const engine = require('playwright')[NAME];

const ROOT = path.resolve(__dirname, '../..');

(async () => {
  const browser = await engine.launch();
  const ctx = await browser.newContext({ viewport: { width: 402, height: 874 } });
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    const file = path.join(ROOT, u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname);
    if (u.hostname !== 'app.test' || !fs.existsSync(file)) return route.abort();
    route.fulfill({ body: fs.readFileSync(file), contentType: (file.endsWith('.js') ? 'text/javascript' : 'text/html') + '; charset=utf-8' });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://app.test/karte/');
  let over = 0;
  for (let i = 0; i < 20; i++) {
    over = Math.max(over, await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
    await page.waitForTimeout(60);
  }
  assert.equal(over, 0, 'horizontal overflow');
  await page.waitForTimeout(400);
  await page.emulateMedia({ media: 'print' });
  const hidden = await page.$$eval('#chart [data-w] .w, #chart [data-w], #chart [data-r]', (els) => els.filter((el) => {
    const s = getComputedStyle(el);
    return s.opacity !== '1' || (s.clipPath !== 'none');
  }).length);
  assert.equal(hidden, 0);
  assert.deepEqual(errors, []);
  await browser.close();
  console.log('ok: karte print');
})().catch((e) => { console.error(e); process.exit(1); });
