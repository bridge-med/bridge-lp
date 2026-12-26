// 保存できないとき、二度手間さがしが黙らないことを確かめる。node nidodema/tests/save.e2e.cjs(Playwright。BROWSER で firefox / webkit も選べる)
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
    const url = `http://127.0.0.1:${server.address().port}/nidodema/`;
    const full = (on) => page.evaluate((v) => { window.__full = v; }, on);
    await page.goto(url);
    const warn = page.locator('#save-warn');
    await page.click('#intro-start');
    await page.click('.dept-item >> nth=0');
    await full(true);
    await page.click('[data-toggle] >> nth=0');
    assert.equal(await warn.isVisible(), true, '保存できないことを知らせる');
    assert.equal(await page.locator('[data-toggle] >> nth=0').getAttribute('aria-expanded'), 'true', 'チェックは画面に残る');
    await full(false);
    await page.click('[data-toggle] >> nth=1');
    assert.equal(await warn.isVisible(), false);
    assert.equal(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('nidodema_v1')).sel).length), 2);
    // 別のタブが部署を変えても、開いている結果と、コピーする中身は変わらない
    await page.click('#check-result');
    await page.evaluate(() => { navigator.clipboard.writeText = (t) => { window.__copied = t; return Promise.resolve(); }; });
    await page.click('#result-copy');
    const before = await page.evaluate(() => window.__copied);
    const dept = () => page.evaluate(() => JSON.parse(localStorage.getItem('nidodema_v1')).dept);
    const mine = await dept();
    const other = await context.newPage();
    other.on('dialog', (d) => d.accept());
    await other.goto(url);
    await other.click('#intro-continue');
    await other.click('#check-dept-change');
    await other.click('.dept-item >> nth=1');
    await page.waitForFunction((d) => JSON.parse(localStorage.getItem('nidodema_v1')).dept !== d, mine);
    await page.click('#result-copy');
    assert.equal(await page.evaluate(() => window.__copied), before);
    await page.evaluate(() => localStorage.setItem('nidodema_v1', '{broken'));
    await page.reload();
    assert.equal(await page.evaluate(() => localStorage.getItem('nidodema_v1_bak')), '{broken', '読めない内容は控える');
    // 2タブ(同じ部署): こちらの失敗 → 別のタブの保存 → こちらの回復。どちらの変更も残る
    const fresh = await browser.newContext({ serviceWorkers: 'block' });
    await fresh.route(/^https:\/\//, (r) => r.abort());
    await fresh.addInitScript(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (window.__full) throw new DOMException('full', 'QuotaExceededError');
        return set.call(this, k, v);
      };
    });
    const a = await fresh.newPage();
    const b = await fresh.newPage();
    await a.goto(url);
    await a.click('#intro-start');
    await a.click('.dept-item >> nth=0');
    const row = (p, i) => p.click(`#task-list [data-toggle] >> nth=${i}`);
    await row(a, 0); // 外す項目
    await b.goto(url);
    await b.click('#intro-continue');
    await a.evaluate(() => { window.__full = true; });
    await row(a, 0);
    await row(a, 1);
    await row(b, 2);
    await row(b, 3);
    await b.fill('#custom-label', '別のタブで足した作業');
    await b.click('#custom-cls .chip >> nth=0');
    await b.click('#custom-add');
    await a.waitForFunction(() => JSON.parse(localStorage.getItem('nidodema_v1')).custom.length === 1);
    await a.evaluate(() => { window.__full = false; });
    await a.fill('#custom-label', 'こちらで足した作業');
    await a.click('#custom-cls .chip >> nth=1');
    await a.click('#custom-add');
    const got = await a.evaluate(() => JSON.parse(localStorage.getItem('nidodema_v1')));
    const ids = await a.$$eval('#task-list [data-toggle]', (els) => els.map((e) => e.dataset.toggle));
    assert.deepEqual(Object.keys(got.sel).sort(), [ids[1], ids[2], ids[3]].sort(), '外した項目は外れ、両方の印が残る');
    assert.deepEqual(got.custom.map((c) => c.label).sort(), ['こちらで足した作業', '別のタブで足した作業'].sort());
    await fresh.close();
    // 選んでいない頻度や時間を、こちらで決めて合計や紙に載せない
    const first = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await first.route(/^https:\/\//, (r) => r.abort());
    const p = await first.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(url);
    await p.click('#intro-start');
    await p.click('.dept-item >> nth=0');
    await row(p, 0);
    await row(p, 1);
    const paper = () => p.evaluate(() => document.getElementById('sheet').textContent);
    await p.click('#check-result');
    assert.doesNotMatch(await p.innerText('#result-stmt'), /時間/);
    assert.match(await paper(), /見直せそうな手作業: 2件/);
    assert.doesNotMatch(await paper(), /月およそ/);
    await p.goBack();
    await p.click('#task-list [data-f="w1"] >> nth=0');
    await p.click('#task-list [data-m="m30"] >> nth=0');
    const tops = await p.$$eval('#task-list .chips >> nth=0 >> .chip', (els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    assert.equal(new Set(tops).size, 1, '4つの選択肢が1段に並ぶ');
    await p.click('#check-result');
    assert.match(await p.innerText('#result-stmt'), /月およそ2時間/);
    assert.match(await p.innerText('#result-unset'), /1件は頻度か時間が未選択/);
    assert.match(await paper(), /2件、月およそ2時間\(入力にもとづく目安。時間が未選択の1件は含まない\)/);
    await p.reload();
    await p.click('#intro-continue');
    assert.equal(await p.locator('#task-list [data-toggle][aria-expanded="true"]').count(), 2, '頻度を選んでいない印も残る');
    await first.close();
    assert.deepEqual(errors, []);
    console.log('ok: nidodema');
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
