// 保存できないとき、ごきげん回復ガチャが黙らないこと、設定に動く切り替えだけが出ることを確かめる。node gokigen-gacha/tests/save.e2e.cjs(Playwright。BROWSER で firefox / webkit も選べる)
'use strict';
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const pw = require('playwright');

const root = path.resolve(__dirname, '../..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

(async () => {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split(/[?#]/)[0]));
    if (file.endsWith(path.sep)) file += 'index.html';
    if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await pw[process.env.BROWSER || 'chromium'].launch();
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await context.route(/^https:\/\//, (r) => r.abort());
    // window.__full を立てると、そこから先の localStorage への書き込みが失敗する
    await context.addInitScript(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (window.__full) throw new DOMException('full', 'QuotaExceededError');
        return set.call(this, k, v);
      };
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    const url = `http://127.0.0.1:${server.address().port}/gokigen-gacha/`;
    const full = (on) => page.evaluate((v) => { window.__full = v; }, on);
    await page.goto(url);
    await page.click('[data-action="spin-now"] >> nth=0');
    await page.waitForSelector('[data-action="did-it"]');
    await full(true);
    await page.click('[data-action="did-it"]');
    assert.match(await page.textContent('#screen'), /保存できていません/);
    await full(false);
    await page.evaluate(() => localStorage.setItem('gokigenGacha:v1', '{broken'));
    await page.reload();
    assert.equal(await page.evaluate(() => localStorage.getItem('gokigenGacha:v1:bak')), '{broken', '読めない内容は控える');
    // 通知を出す仕組みはないので、設定に出さない。前の版で保存した値は、ほかの設定を変えても残る
    await page.evaluate(() => localStorage.setItem('gokigenGacha:v1', JSON.stringify({ settings: { notifyEnabled: true, notifyTime: '07:30', showPote: true, sound: true, seasonal: true } })));
    await page.reload();
    await page.click('[data-tab="settings"]');
    assert.doesNotMatch(await page.textContent('#screen'), /通知|リマインダー|お知らせ/);
    assert.equal(await page.locator('#screen input').count(), 0);
    assert.deepEqual(await page.locator('[role="switch"]').evaluateAll((b) => b.map((x) => x.dataset.key)), ['showPote', 'seasonal', 'sound']);
    await page.click('[data-key="sound"]');
    assert.equal(await page.getAttribute('[data-key="sound"]', 'aria-checked'), 'false');
    assert.deepEqual(await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('gokigenGacha:v1')).settings; return [s.notifyEnabled, s.notifyTime, s.sound]; }), [true, '07:30', false]);
    assert.deepEqual(errors, []);
    console.log('ok: gokigen-gacha');
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
