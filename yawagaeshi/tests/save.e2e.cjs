// 保存できないとき、やわ返が成功と言わないことと、別のタブの履歴を消さないことを確かめる。node yawagaeshi/tests/save.e2e.cjs(Playwright。BROWSER で firefox / webkit も選べる)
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
    const url = `http://127.0.0.1:${server.address().port}/yawagaeshi/`;
    const full = (on) => page.evaluate((v) => { window.__full = v; }, on);
    await page.goto(url);
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('yawagaeshi:v1') || '{"history":[]}').history);
    const make = (p, text) => p.evaluate((t) => window.Store.addGeneration({ userIntent: t, channel: 'メール' }, { suggestions: [{ label: 'ちょうどいい', text: t }] }), text);
    await make(page, '一つ目');
    const other = await context.newPage();
    await other.goto(url);
    await make(other, '二つ目');
    await make(page, '三つ目');
    assert.equal((await stored()).length, 3, '別のタブの下書きを消さない');

    await page.reload();
    await page.click('[data-tab="history"]');
    await page.click('.hist >> nth=0');
    await full(true);
    await page.click('[data-fav] >> nth=0');
    assert.match(await page.textContent('#toast'), /保存できないため/);
    assert.equal(await page.locator('.fav-btn.on').count(), 0, '印を付けたように見せない');
    await page.click('#del-item');
    assert.match(await page.textContent('#toast'), /削除できませんでした/);
    assert.equal((await stored()).length, 3);
    await page.click('[data-tab="history"]');
    await page.click('#clear-all');
    assert.match(await page.textContent('#toast'), /消せませんでした/);
    assert.equal(await page.locator('.hist').count(), 3, '消えたように見せない');

    // 作った下書きは画面に出し、保存できていないと伝える
    await page.click('[data-tab="input"]');
    await page.fill('#f-intent', '明日は休みます');
    await page.click('#screen .btn-primary');
    await page.click('#screen .btn-primary');
    await page.waitForSelector('.sug');
    assert.match(await page.textContent('#screen'), /この端末に保存できていません/);

    await page.evaluate(() => { window.__full = false; localStorage.setItem('yawagaeshi:v1', '{"history":[null,{"id":"a","tones":5,"suggestions":5}]}'); });
    await page.reload();
    await page.click('[data-tab="history"]');
    assert.equal(await page.locator('.hist').count(), 1, '壊れた行があっても開ける');
    assert.ok(await page.evaluate(() => localStorage.getItem('yawagaeshi:v1:bak')));
    assert.deepEqual(errors, []);
    console.log('ok: yawagaeshi');
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
