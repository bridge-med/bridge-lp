// node iikae/tests/save.e2e.cjs (Playwright の Chromium。サーバー不要)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const NAME = process.env.BROWSER || 'chromium';   // chromium / firefox / webkit
const engine = require('playwright')[NAME];

const ROOT = path.resolve(__dirname, '../..');
const KEY = 'kotoba_v1';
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
  const errors = [];
  async function open() {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('http://app.test/iikae/');
    await page.click('#intro-start');
    return page;
  }
  const star = (page, i) => page.click(`.word-star >> nth=${i}`);
  const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), KEY);

  const a = await open();
  await a.evaluate(() => {
    window.__set = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
  });
  await star(a, 0);
  assert.equal(await a.textContent('#toast'), '保存できませんでした');
  assert.ok(await a.isVisible('.save-note'));
  assert.equal(await stored(a), null);
  await a.evaluate(() => { Storage.prototype.setItem = window.__set; });
  await star(a, 1);
  assert.equal((await stored(a)).saved.length, 2);
  assert.ok(await a.isHidden('.save-note'));

  const b = await open();
  await star(b, 2);
  await star(a, 3);
  assert.equal((await stored(a)).saved.length, 4);

  await a.evaluate((k) => localStorage.setItem(k, '{broken'), KEY);
  await a.reload();
  await a.click('#intro-start');
  await star(a, 0);
  assert.equal(await a.evaluate((k) => localStorage.getItem(k + '_broken'), KEY), '{broken');

  assert.deepEqual(errors, []);
  await browser.close();
  console.log('ok: iikae save');
})().catch((e) => { console.error(e); process.exit(1); });
