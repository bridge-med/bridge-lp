// node moyamoya/tests/flow.e2e.cjs — 二度押しで次の問いまで答えないこと。結果は、行動と相談先を先に出し、残りを1枚に畳むこと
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

  // 結果: 型 → 明日からできる小さな行動 → 相談先 → 畳んだ1枚。畳んでも、型の文は全部残っている
  await page.setViewportSize({ width: 390, height: 844 });
  const r = await page.evaluate(() => {
    const root = document.querySelector('.screen-result');
    const top = (e) => e.getBoundingClientRect().top;
    const now = [...root.querySelectorAll('h3')].find((h) => h.textContent === '明日からできる小さな行動');
    const type = Object.values(MOYA_TYPES).find((t) => t.actions.every((x) => root.textContent.includes(x)));
    return {
      order: [root.querySelector('.result-hero'), now, root.querySelector('.support'), root.querySelector('.result-more')].map(top),
      cards: root.querySelectorAll('.card').length,
      missing: [...type.values, ...type.scenes, ...type.actions, type.environment, type.beforeMove, type.workstyle, type.skills].filter((x) => !root.textContent.includes(x)),
      low: [...root.querySelectorAll('.result-more summary')].filter((e) => Math.round(e.getBoundingClientRect().height * 10) < 440).length,
      over: document.documentElement.scrollWidth - innerWidth,
    };
  });
  assert.deepEqual(r.order, [...r.order].sort((x, y) => x - y), '行動と相談先が、畳んだ所より先にない');
  assert.ok(r.cards <= 4, `カードが${r.cards}枚ある`);
  assert.deepEqual(r.missing, [], '畳んだときに文が落ちている');
  assert.equal(r.low, 0, '畳む見出しが44pxに足りない');
  assert.ok(r.over <= 0, '横にはみ出す');
  // 押すと開く。印刷のときは全部開き、終わると元に戻る
  const open = () => page.locator('.result-more details[open]').count();
  const all = await page.locator('.result-more details').count();
  const before = await open();
  await page.click('.result-more details:not([open]) summary >> nth=0');
  assert.equal(await open(), before + 1);
  await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
  assert.equal(await open(), all, '印刷のときに、畳んだ所が開かない');
  await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  assert.equal(await open(), before + 1, '印刷のあと、元に戻らない');
  assert.deepEqual(errors, []);
  await browser.close();
  console.log('ok: moyamoya');
})().catch((e) => { console.error(e); process.exit(1); });
