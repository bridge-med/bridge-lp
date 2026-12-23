// 保存できないとき、診断の途中経過が残らないと知らせることを確かめる。node pmi-quest/tests/save.e2e.cjs(Playwright。BROWSER で firefox / webkit も選べる)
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
    const url = `http://127.0.0.1:${server.address().port}/pmi-quest/`;
    const full = (on) => page.evaluate((v) => { window.__full = v; }, on);
    await page.goto(url);
    await page.click('[data-action="start"]');
    await page.click('[data-action="begin"]');
    await full(true);
    await page.click('.choice >> nth=0');
    assert.match(await page.textContent('#app'), /保存できていません/);
    assert.match(await page.textContent('.quiz-count'), /Q2/, '診断は続けられる');
    await full(false);
    await page.click('.choice >> nth=0');
    assert.equal(await page.locator('.save-warn').count(), 0);
    // 途中の記録があるときは、続きが主ボタン
    await page.reload();
    assert.match(await page.getAttribute('.btn-primary', 'data-action'), /resume/);
    // 偏りのない答えのとき、判定した型を 0 と並べず、理由を書く。確認リストは A4 1枚に収まる
    await page.click('[data-action="resume"]');
    for (let i = await page.evaluate(() => Number(document.querySelector('.quiz-count').textContent.match(/\d+/)[0]) - 1); i < 10; i++) await page.click(`.choice >> nth=${i % 4}`);
    assert.match(await page.textContent('.result-type'), /バランサー型/);
    assert.match(await page.textContent('#app'), /1つの型に偏りませんでした/);
    assert.ok(!(await page.locator('.score-num').allTextContents()).includes('0'));
    if ((process.env.BROWSER || 'chromium') === 'chromium') {
      const pdf = (await page.pdf({ format: 'A4', preferCSSPageSize: true })).toString('latin1');
      assert.equal((pdf.match(/\/Type\s*\/Page\b(?!s)/g) || []).length, 1);
    }
    assert.deepEqual(errors, []);
    console.log('ok: pmi-quest');
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
