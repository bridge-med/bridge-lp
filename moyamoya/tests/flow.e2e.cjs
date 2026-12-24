// node moyamoya/tests/flow.e2e.cjs — 二度押しで次の問いまで答えないこと
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const NAME = process.env.BROWSER || 'chromium';   // chromium / firefox / webkit
const engine = require('playwright')[NAME];

const ROOT = path.resolve(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

(async () => {
  const browser = await engine.launch();
  const ctx = await browser.newContext();
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    const file = path.join(ROOT, u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname);
    if (u.hostname !== 'app.test' || !fs.existsSync(file)) return route.abort();
    route.fulfill({ body: fs.readFileSync(file), contentType: (TYPES[path.extname(file)] || 'text/plain') + '; charset=utf-8' });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://app.test/moyamoya/');
  await page.click('[data-action=start]');
  await page.click('[data-action=begin]');
  await page.dblclick('.choice >> nth=0');
  assert.match(await page.textContent('.quiz-count'), /Q2 /);
  while (await page.locator('.choice').count()) await page.click('.choice >> nth=1');
  page.once('dialog', (d) => d.dismiss());
  await page.click('[data-action=retry]');
  assert.equal(await page.locator('.screen-result').count(), 1);
  assert.deepEqual(errors, []);
  await browser.close();
  console.log('ok: moyamoya double click');
})().catch((e) => { console.error(e); process.exit(1); });
