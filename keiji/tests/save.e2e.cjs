// 保存できないとき、掲示じたくが黙らないことを確かめる。node keiji/tests/save.e2e.cjs(Playwright。BROWSER で firefox / webkit も選べる)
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
    const url = `http://127.0.0.1:${server.address().port}/keiji/`;
    const full = (on) => page.evaluate((v) => { window.__full = v; }, on);
    await page.goto(url);
    const warn = page.locator('#save-warn');
    await page.click('.type-card >> nth=0');
    await page.fill('#f-_facility', 'てすと医院');
    assert.equal(await warn.isVisible(), false);
    await full(true);
    await page.fill('#f-_signer', '院長');
    assert.equal(await warn.isVisible(), true, '保存できないことを知らせる');
    assert.equal(await page.inputValue('#f-_signer'), '院長', '入力は残る');
    await full(false);
    await page.fill('#f-_signer', '事務長');
    assert.equal(await warn.isVisible(), false);
    // 別のタブの保存で、保存できていない入力と開いている種類を置き換えない
    const other = await context.newPage();
    await other.goto(url);
    await full(true);
    await page.fill('#f-_signer', '残す肩書');
    await other.click('.type-card >> nth=1');
    await page.waitForFunction(() => document.querySelector('#form-title'));
    await full(false);
    await page.fill('#f-_facility', 'てすと医院2');
    const s = await page.evaluate(() => JSON.parse(localStorage.getItem('keiji_v1')));
    assert.equal(s.common.signer, '残す肩書');
    // 別のタブが別の種類を開いても、このタブは開いている種類の掲示を作る
    await other.click('#form-back');
    await other.click('.type-card >> nth=1');
    await page.fill('#f-_facility', 'てすと医院3');
    await other.fill('#f-_signer', '別のタブ');
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('keiji_v1')).common.signer === '別のタブ');
    await page.fill('#f-_facility', 'てすと医院4');
    const mine = await page.textContent('#form-title');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('keiji_v1')).typeId), await page.evaluate((n) => KEIJI_TYPES.find((t) => t.name === n).id, mine));
    // 2タブ: こちらの失敗 → 別のタブの保存 → こちらの回復。どちらの欄も残る
    const b = await context.newPage();
    await b.goto(url);
    await b.click('.type-card >> nth=0');
    await page.goto(url);
    await page.click('.type-card >> nth=0');
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('keiji_v1')));
    await full(true);
    await page.fill('#f-_signer', '未保存の肩書');
    await b.fill('#f-_facility', '別のタブの医院');
    await b.locator('#form-fields input[type="date"]').first().fill('2027-01-05');
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('keiji_v1')).common.facility === '別のタブの医院');
    const theirs = await stored();
    await full(false);
    await page.fill('#f-_signer', '回復後の肩書');
    const after = await stored();
    assert.equal(after.common.signer, '回復後の肩書');
    assert.equal(after.common.facility, '別のタブの医院');
    assert.deepEqual(after.data, theirs.data, '別のタブの日付を消さない');
    // 打ち終えて保存済みの欄を、保存できない間に離れても、別のタブの直しを古い値で戻さない
    await page.fill('#f-_facility', 'こちらの医院');
    await full(true);
    await b.fill('#f-_facility', '別のタブで直した医院');
    await page.locator('#f-_facility').evaluate((e) => e.dispatchEvent(new Event('change', { bubbles: true })));
    await full(false);
    await page.fill('#f-_signer', '最後の肩書');
    assert.equal((await stored()).common.facility, '別のタブで直した医院');
    // 長い施設名は、空白のところでだけ折り返す(名前の途中で切らない)
    await page.goto(url);
    await page.click('.type-card >> nth=6');
    await page.fill('#f-title', '駐車場工事のお知らせ');
    await page.fill('#f-body', '第2駐車場をご利用いただけません。');
    await page.fill('#f-_facility', '医療法人架空会 架空まち整形外科リハビリテーションクリニック');
    await page.click('#form-fields ~ * button[type="submit"], button[type="submit"] >> nth=-1');
    await page.waitForSelector('.poster-foot', { state: 'attached' });
    const rects = await page.evaluate(() => {
      const node = document.querySelector('.poster-foot span').firstChild;
      const i = node.data.indexOf('架空まち');
      const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 4);
      return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
    });
    assert.equal(rects, 1, '施設の名前が途中で折り返している');
    assert.deepEqual(errors, []);
    console.log('ok: keiji');
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
