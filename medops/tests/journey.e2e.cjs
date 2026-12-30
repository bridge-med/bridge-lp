// 医療管理実務ライブラリを、使う人の順で通す: 探す → 書式を開く → キーボードで書く欄を開く → 書く・印を付ける → 変わった入力・長い文 → 開き直す → 月次の数字に変わった値。幅と向きとダーク。
// 保存の失敗・控え・紙・期限の計算は save.e2e.cjs。node medops/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const { journey, ODD } = require('../../scripts/quality/journey.cjs');

journey('medops', async (t) => {
  const base = `${t.base}/medops`;
  const page = await t.open();
  const ready = (p = page) => p.waitForSelector('#sheet.is-ready');

  // はじめて開く: トップから探す。当たらない語・HTML でも壊れず、消せば一覧に戻る
  await page.goto(`${base}/`);
  await t.sizes(page, 'トップ');
  await page.fill('#homeQ', '開業');
  await page.press('#homeQ', 'Enter');
  await page.waitForSelector('#tplList > a:not([hidden])'); // 絞り込みが先に効くと、先頭の行は隠れている
  await page.waitForFunction(() => document.querySelectorAll('#tplList > a[hidden]').length > 0);
  const all = await page.evaluate(() => document.querySelectorAll('#tplList > a').length);
  const shown = () => page.locator('#tplList > a:visible').count();
  assert.ok(await shown() >= 1 && await shown() < all, '「開業」で絞れていない');
  await page.fill('#fQ', ODD.html);
  await page.waitForFunction(() => !document.querySelector('#tplList > a:not([hidden])') || [...document.querySelectorAll('#tplList > a')].every((a) => !a.getClientRects().length));
  await t.plain(page, '探す');
  await t.fits(page, '当たらない語');
  await page.fill('#fQ', '');
  await page.waitForFunction((n) => [...document.querySelectorAll('#tplList > a')].filter((a) => a.getClientRects().length).length === n, all);

  // 書式を開く(開業の工程表)。向きを変えても、書いた中身は残る
  await page.goto(`${base}/templates/opening-schedule/`);
  await ready();
  await page.fill('[data-field="_org"]', ODD.html);
  await page.fill('[data-field="_by"]', ODD.emoji);
  await page.fill('[data-field="opener"]', `${ODD.word} ${ODD.wide}`);
  await page.fill('[data-field="place"]', ODD.long);
  for (const day of ['0001-01-01', '9999-12-31', '', '2027-04-01']) {
    await page.fill('[data-base]', day);
    await page.dispatchEvent('[data-base]', 'change');
    assert.doesNotMatch(await page.innerText('#sheet'), /NaN|Invalid|undefined/, `基準日 ${day || '空'}: 画面に計算できない値が出ている`);
    await t.fits(page, `基準日 ${day || '空'}`);
  }
  // キーボード: 印は Space、書く欄は Enter で開き、開いた欄に書ける
  const box = page.locator('#sheet input[type="checkbox"][data-f="c"]').first();
  await box.focus();
  await page.keyboard.press('Space');
  assert.equal(await box.isChecked(), true);
  const more = page.locator('#sheet .sc-more').first();
  await more.focus();
  await page.keyboard.press('Enter');
  assert.equal(await more.getAttribute('aria-expanded'), 'true');
  await t.tab(page, 4, '開いた項目');
  const typed = () => page.$$eval('#sheet input:not([type="checkbox"]), #sheet textarea', (l) => l.map((e) => e.value));
  await t.rotate(page, typed, '書式');
  await t.plain(page, '書式');
  await t.sizes(page, '書式(書いた後)');

  // 開き直す: 書いた中身と印が残る
  const before = await typed();
  // 前のタブを離れてから開き直す。保存は入力の 0.4 秒後で、待ちきれない分は頁を離れるとき(pagehide)に書き切る。
  // 開いたまま次のタブを作ると pagehide が起きず、速い検査機では、基準日を書く前の記録を読んでいた
  await page.goto('about:blank');
  const later = await t.again(page);
  await later.goto(`${base}/templates/opening-schedule/`);
  await ready(later);
  assert.deepEqual(await later.$$eval('#sheet input:not([type="checkbox"]), #sheet textarea', (l) => l.map((e) => e.value)), before);
  assert.equal(await later.locator('#sheet input[type="checkbox"][data-f="c"]').first().isChecked(), true);
  await t.plain(later, '書式(開き直し)');

  // 月次の数字: 負の数・巨大な数・全角・0 でも、差の欄に計算できない値を出さない
  await later.goto(`${base}/templates/monthly-management/`);
  await ready(later);
  const row = later.locator('[data-table="nums"] .st-row').nth(0);
  const df = async () => `${await row.locator('[data-df="prev"]').textContent()} / ${await row.locator('[data-df="last"]').textContent()}`;
  for (const [prev, now, last] of [['0', '120', '0'], ['-5', '5', '-0'], [ODD.huge, '1', ODD.huge], [ODD.wide, '１５０', '１,０００'], ['1e309', '12', 'Infinity'], [ODD.html, ODD.emoji, ODD.blank], ['100', '', '100']]) {
    await row.locator('[data-c="prev"]').fill(prev); await row.locator('[data-c="now"]').fill(now); await row.locator('[data-c="last"]').fill(last);
    assert.doesNotMatch(await df(), /NaN|Infinity|undefined|∞/, `前月 ${prev.slice(0, 12)} 今月 ${now.slice(0, 12)}: 差の欄に計算できない値が出ている(${await df()})`);
  }
  await row.locator('[data-c="why"]').fill(ODD.word);
  await t.plain(later, '月次の数字');
  await t.sizes(later, '月次の数字');

  // ダーク
  const dark = await t.open({ scheme: 'dark' });
  await dark.goto(`${base}/templates/opening-schedule/`);
  await ready(dark);
  await dark.fill('[data-field="_org"]', 'てすと医院');
  await t.readable(dark, 'ダーク(書式)');

  // 端末の保存データが壊れていても(JSON でない・形が違う・巨大・保存できない・読めない)、画面が出て、入力し直せる
  await t.broken({ url: `${base}/templates/opening-schedule/`, keys: ['medops-sheet:opening-schedule:unread'], keep: ['medops-sheet:opening-schedule'], async redo(p) {
    await ready(p);
    await p.fill('[data-field="_org"]', '入力し直し医院');
    const box = p.locator('#sheet input[type="checkbox"][data-f="c"]').first();
    await box.check();
    assert.equal(await p.inputValue('[data-field="_org"]'), '入力し直し医院');
  } });
});
