// 保存できないとき、診断の途中経過が残らないと知らせること。結果は確認リストを先に出し、講評を1枚にまとめることを確かめる。node pmi-quest/tests/save.e2e.cjs(Playwright。BROWSER で firefox / webkit も選べる)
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
    // 結果: 型の名前と一言 → 着任30日の確認リスト → 講評1枚。まとめても、型の文は全部残っている
    const r = await page.evaluate(() => {
      const root = document.querySelector('.screen-result');
      const type = Object.values(PMI_TYPES).find((t) => t.typeName === root.querySelector('.result-type').textContent);
      return {
        order: ['.result-hero', '.checklist', '.review', '.share-sec'].map((q) => root.querySelector(q) && root.querySelector(q).getBoundingClientRect().top),
        cards: root.querySelectorAll('.card').length,
        missing: [type.catch, type.description, ...type.strengths, ...type.cautions, ...type.kpis, ...type.actions, type.roles, type.skills, ...PMI_CHECKS, ...PMI_EXTRA_CHECKS].filter((x) => !root.textContent.includes(x)),
        over: document.documentElement.scrollWidth - innerWidth,
      };
    });
    assert.ok(r.order.every((v, i) => v !== null && (!i || v > r.order[i - 1])), `確認リストが先、講評がその後に並んでいない ${r.order}`);
    assert.equal(r.cards, 4, 'カードの枚数');
    assert.deepEqual(r.missing, [], 'まとめたときに文が落ちている');
    assert.ok(r.over <= 0, '横にはみ出す');
    // 紙には確認リストだけが出る
    await page.emulateMedia({ media: 'print' });
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.screen-result > *')].filter((e) => e.offsetHeight).map((e) => e.classList.contains('checklist'))), [true]);
    await page.emulateMedia({ media: null });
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
