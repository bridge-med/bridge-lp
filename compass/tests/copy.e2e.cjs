// node compass/tests/copy.e2e.cjs — コピーできないのに「コピーしました」と出ないこと
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const NAME = process.env.BROWSER || 'chromium';   // chromium / firefox / webkit
const engine = require('playwright')[NAME];

const ROOT = path.resolve(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

(async () => {
  const browser = await engine.launch();
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    const file = path.join(ROOT, u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname);
    if (u.hostname !== 'app.test' || !fs.existsSync(file)) return route.abort();
    route.fulfill({ body: fs.readFileSync(file), contentType: (TYPES[path.extname(file)] || 'text/plain') + '; charset=utf-8' });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://app.test/compass/');
  // 全問に最初の選択肢で答えた状態を作り、結果から始める
  await page.evaluate(() => {
    const a = { profession: window.COMPASS_DATA.PROFESSIONS[0].id };
    window.COMPASS_DATA.QUESTIONS.forEach((q) => {
      if (q.type !== 'text') a[q.id] = q.type === 'multi' ? [q.options[0].id] : q.options[0].id;
    });
    sessionStorage.setItem('bridge-compass', JSON.stringify({ step: 'result', answers: a }));
  });
  await page.reload();
  await page.waitForSelector('[data-act=share]');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    document.execCommand = () => false;
  });
  await page.click('[data-act=share]');
  assert.match(await page.textContent('#cpToast'), /コピーできませんでした/);
  // やり直しは確かめてから。やめれば結果は残る
  page.once('dialog', (d) => d.dismiss());
  await page.click('[data-act=restart]');
  await page.waitForTimeout(400);
  assert.equal(await page.locator('.cp-result').count(), 1);
  assert.deepEqual(errors, []);
  await browser.close();
  console.log('ok: compass copy');
})().catch((e) => { console.error(e); process.exit(1); });
