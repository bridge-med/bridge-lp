// node tanaoroshi/tests/save.e2e.cjs (Playwright の Chromium。サーバー不要)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const NAME = process.env.BROWSER || 'chromium';   // chromium / firefox / webkit
const engine = require('playwright')[NAME];

const ROOT = path.resolve(__dirname, '../..');
const URL_ = 'http://app.test/tanaoroshi/';
const KEY = 'tanaoroshi_v1';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

(async () => {
  const browser = await engine.launch();
  const errors = [];
  async function context() {
    const ctx = await browser.newContext();
    await ctx.route('**/*', (route) => {
      const u = new URL(route.request().url());
      const file = path.join(ROOT, u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname);
      if (u.hostname !== 'app.test' || !fs.existsSync(file)) return route.abort();
      route.fulfill({ body: fs.readFileSync(file), contentType: (TYPES[path.extname(file)] || 'text/plain') + '; charset=utf-8' });
    });
    return ctx;
  }
  async function open(ctx) {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(URL_);
    return page;
  }
  async function start(page) {
    if (await page.isVisible('#intro-continue')) await page.click('#intro-continue');
    else { await page.click('#intro-start'); await page.click('.role-item >> nth=0'); }
  }
  const stored = (page) => page.evaluate((k) => localStorage.getItem(k), KEY);

  // 保存できないときは知らせ、入力は残す。直れば次の保存で書く
  let ctx = await context();
  let page = await open(ctx);
  await start(page);
  await page.evaluate(() => {
    window.__set = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
  });
  await page.fill('#f-scene', '保存できない場面');
  await page.click('#quest-next');
  assert.ok(await page.isVisible('.save-note'));
  assert.match(await page.textContent('.save-note'), /保存できていません/);
  await page.evaluate(() => { Storage.prototype.setItem = window.__set; });
  await page.click('#quest-prev');
  assert.equal(await page.inputValue('#f-scene'), '保存できない場面');
  assert.ok(await page.isHidden('.save-note'));
  assert.match(await stored(page), /保存できない場面/);
  await ctx.close();

  // 書いてすぐ「次へ」を押している間に、保存できない知らせが出ても、ボタンがずれて押し損ねない
  ctx = await context();
  page = await open(ctx);
  await start(page);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await page.setViewportSize({ width: 1280, height: 1600 }); // 画面の先頭では、ずれた位置をブラウザが補わない
  await page.fill('#f-scene', '押している間');
  const next = await page.locator('#quest-next').boundingBox();
  await page.mouse.move(next.x + next.width / 2, next.y + 4);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  assert.ok(await page.isEnabled('#quest-prev'), '「次へ」が効いていない');
  assert.ok(await page.isVisible('.save-note'));
  // 押し終えた後は、待っていた保存がこれまでどおり動く
  await page.fill('#f-scene', '2問目の途中');
  await page.waitForTimeout(700);
  await page.click('#quest-prev');
  await page.click('#quest-next');
  assert.equal(await page.inputValue('#f-scene'), '2問目の途中');
  await ctx.close();

  // 2つのタブ: 開いただけの側が、もう一方の答えを消さない
  ctx = await context();
  const a = await open(ctx);
  await start(a);
  const b = await open(ctx);
  await start(b);
  await b.fill('#f-scene', 'Bで書いた1問目');
  await b.click('#quest-next');
  await a.click('#quest-next');
  await a.fill('#f-scene', 'Aで書いた2問目');
  await a.click('#quest-next');
  const answers = JSON.parse(await stored(a)).answers;
  assert.equal(answers[0] && answers[0].scene, 'Bで書いた1問目');
  assert.equal(answers[1] && answers[1].scene, 'Aで書いた2問目');
  await ctx.close();

  // 読めないデータは控えを残す
  ctx = await context();
  page = await open(ctx);
  await page.evaluate((k) => localStorage.setItem(k, '{broken'), KEY);
  await page.reload();
  await start(page);
  await page.fill('#f-scene', 'x');
  await page.click('#quest-next');
  assert.equal(await page.evaluate((k) => localStorage.getItem(k + '_broken'), KEY), '{broken');

  // 知らせを閉じた後に別の壊れたデータが出たら、もう一度知らせる。書き出しには両方が入る
  await page.getByRole('button', { name: 'この知らせを閉じる' }).click();
  await page.reload();
  assert.equal(await page.locator('.save-note:visible').count(), 0);
  await page.evaluate((k) => localStorage.setItem(k, '[another'), KEY);
  await page.reload();
  await page.locator('.save-note:visible').waitFor();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '元のデータを書き出す' }).click()]);
  const kept = require('node:fs').readFileSync(await file.path(), 'utf8');
  assert.ok(kept.includes('{broken') && kept.includes('[another'), kept);
  await ctx.close();

  assert.deepEqual(errors, []);
  await browser.close();
  console.log('ok: tanaoroshi save');
})().catch((e) => { console.error(e); process.exit(1); });
