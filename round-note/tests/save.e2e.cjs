// 保存に失敗したときの画面を確かめる。node round-note/tests/save.e2e.cjs(Playwright の Chromium)
'use strict';
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const pw = require('playwright');

const root = path.resolve(__dirname, '../..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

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
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    await page.route(/^https:\/\//, (r) => r.abort());
    await page.addInitScript(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (window.__full && this === window.localStorage) throw new DOMException('full', 'QuotaExceededError');
        return set.call(this, k, v);
      };
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/round-note/`);
    await page.fill('[data-form="add-facility"] [name="name"]', '一つ目');
    await page.click('[data-form="add-facility"] button.btn');
    await page.waitForSelector('.composer');

    const text = page.locator('.composer textarea');
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('round-note:v1')).items.length);
    await text.fill('受付で待ちが出ている');
    await page.evaluate(() => { window.__full = true; });
    await page.click('.composer button.btn');
    assert.equal(await text.inputValue(), '受付で待ちが出ている', '入力を残す');
    assert.match(await page.textContent('.composer .form-error'), /保存できませんでした/);
    assert.doesNotMatch(await page.textContent('#toast'), /記録しました/);
    assert.equal(await page.locator('.row').count(), 0, '保存できていない記録を並べない');

    // 書きかけは再読み込みしても残る
    await page.reload();
    assert.equal(await page.locator('.composer textarea').inputValue(), '受付で待ちが出ている');
    await page.click('.composer button.btn');
    assert.equal(await stored(), 1);
    assert.equal(await page.locator('.composer textarea').inputValue(), '');
    assert.equal(await page.locator('.row').count(), 1);
    // 失敗の表示から、書いた文をコピーできる。所見は次に保存が通るときに残る
    await text.fill('写しておきたい文');
    await page.evaluate(() => { window.__full = true; });
    await page.click('.composer button.btn');
    assert.equal(await page.locator('.composer [data-action="copy-input"]').count(), 1);
    await page.evaluate(() => { window.__full = false; location.hash = '#/report'; });
    await page.waitForSelector('[data-report="comment"]');
    await page.evaluate(() => { window.__full = true; });
    await page.fill('[data-report="comment"]', '相談がある');
    assert.equal(await page.locator('.panel [data-action="copy-input"]').count(), 1);
    await page.evaluate(() => { window.__full = false; location.hash = '#/'; });
    await page.click('.sites a');
    await page.locator('.composer textarea').fill('別の記録');
    await page.click('.composer button.btn');
    await page.reload();
    await page.goto(page.url().split('#')[0] + '#/report');
    assert.equal(await page.inputValue('[data-report="comment"]'), '相談がある');
    assert.deepEqual(errors, []);
    console.log('ok: save failure keeps input and shows no success');
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
