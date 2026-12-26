// 保存できないとき、いったん保留が「保留しました」と言わないことを確かめる。node ittan-horyu/tests/save.e2e.cjs(Playwright。BROWSER で firefox / webkit も選べる)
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
    const url = `http://127.0.0.1:${server.address().port}/ittan-horyu/`;
    const full = (on) => page.evaluate((v) => { window.__full = v; }, on);
    await page.goto(url);
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('ittan-horyu:v1') || '{"items":[]}').items.length);
    await page.click('[data-tab="add"]');
    await page.fill('#f-name', 'かばん');
    await page.fill('#f-price', '12000');
    await full(true);
    await page.click('#submit-add');
    assert.match(await page.textContent('#toast'), /保存できませんでした/);
    assert.equal(await page.inputValue('#f-name'), 'かばん', '入力は残る');
    assert.equal(await stored(), 0);
    await full(false);
    await page.click('#submit-add');
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('ittan-horyu:v1') || '{"items":[]}').items.length === 1, null, { timeout: 5000 });
    // 使い始めの月に、記録のない先月と比べて「多く見送れた」と言わない
    await page.evaluate(() => {
      const d = JSON.parse(localStorage.getItem('ittan-horyu:v1'));
      Object.assign(d.items[0], { status: 'skipped', decidedAt: new Date().toISOString() });
      localStorage.setItem('ittan-horyu:v1', JSON.stringify(d));
    });
    await page.reload();
    await page.click('[data-tab="monthly"]');
    assert.match(await page.textContent('body'), /¥12,000/);
    assert.doesNotMatch(await page.textContent('body'), /先月/);
    await page.evaluate(() => localStorage.setItem('ittan-horyu:v1', '{broken'));
    await page.reload();
    assert.equal(await page.evaluate(() => localStorage.getItem('ittan-horyu:v1:bak')), '{broken', '読めない内容は控える');
    assert.deepEqual(errors, []);
    console.log('ok: ittan-horyu');
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
