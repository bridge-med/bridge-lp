// 保存できないときに知らせることと、壊れた記録で画面が止まらないことを確かめる。node turnaround12/tests/save.e2e.cjs(Playwright。BROWSER で firefox / webkit も選べる)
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
    const url = `http://127.0.0.1:${server.address().port}/turnaround12/`;
    const full = (on) => page.evaluate((v) => { window.__full = v; }, on);
    await page.goto(url);
    await page.click('[data-action="start"]');
    await full(true);
    await page.click('[data-action="begin"]');
    assert.match(await page.textContent('#app'), /保存できていません/);
    await full(false);
    await page.click('.choice >> nth=0');
    assert.equal(await page.locator('.save-warn').count(), 0);
    // 途中の記録があるときは、続きが主ボタン
    await page.reload();
    assert.match(await page.getAttribute('.btn-primary', 'data-action'), /resume/);
    for (const broken of ['{"screen":"play","stats":1,"deck":[],"week":2}', '{"screen":"clear","stats":{},"last":{},"log":[1],"week":12}', 'null']) {
      await page.evaluate((v) => localStorage.setItem('turnaround12_v1', v), broken);
      await page.reload();
      await page.click('[data-action="start"]');
      assert.equal(await page.locator('[data-action="begin"]').count(), 1);
    }
    assert.deepEqual(errors, []);
    console.log('ok: turnaround12');
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
