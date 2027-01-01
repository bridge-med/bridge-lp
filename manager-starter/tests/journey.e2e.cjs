// 医療管理職スターターを、使う人の順で通す: 現在地チェック(キーボードで答える・戻って直す・結果・やり直す)と、最初の90日(日付・印・メモ・変わった入力・長い文・開き直す・タブの矢印キー)。幅と向きとダーク。
// 保存の失敗・控えの書き出しと読み込み・紙は save.e2e.cjs。node manager-starter/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const { journey, ODD } = require('../../scripts/quality/journey.cjs');

journey('manager-starter', async (t) => {
  const base = `${t.base}/manager-starter`;
  const page = await t.open();

  // 現在地チェック: キーボードだけで始めて答える。答えると次の問いの最初の選択肢へフォーカスが移る
  await page.goto(`${base}/check/`);
  await page.waitForSelector('#diagStart');
  await t.sizes(page, 'チェックの入口');
  await page.focus('#diagStart');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.diag-opt');
  const total = +(await page.textContent('.diag-progress span')).split('/')[1];
  assert.ok(total >= 5, '問いの数が読めない');
  const at = (n) => page.waitForFunction((k) => (document.querySelector('.diag-progress span') || {}).textContent === k, `${n} / ${total}`);
  assert.equal(await page.evaluate(() => document.activeElement.className), 'diag-opt');
  await t.tab(page, 2, 'チェックの問い');
  await page.focus('.diag-opt >> nth=0');
  await page.keyboard.press('Enter');
  await at(2);
  await page.keyboard.press('Space');
  await at(3);
  // 戻って直す: 前の答えに印が残り、選び直せる
  await page.click('#diagBack');
  await at(2);
  assert.equal(await page.getAttribute('.diag-opt >> nth=0', 'aria-pressed'), 'true', '戻ると、前の答えの印が消えている');
  await t.rotate(page, () => page.$$eval('.diag-opt', (l) => l.map((e) => e.getAttribute('aria-pressed'))), 'チェックの問い');
  await page.click('.diag-opt >> nth=2');
  for (let n = 3; n <= total; n++) { await at(n); await page.click(`.diag-opt >> nth=${n % 3}`); }
  // 結果: どの幅でもはみ出さない。やり直すと最初の問いに戻る
  await page.waitForSelector('.diag-result');
  assert.ok(await page.locator('.diag-week li').count(), '今週やることが出ていない');
  await t.sizes(page, 'チェックの結果');
  await t.tab(page, 4, 'チェックの結果');
  await page.click('#diagRestart');
  await page.waitForSelector('.diag-opt');
  assert.equal(await page.locator('.diag-opt[aria-pressed="true"]').count(), 0, 'やり直したのに前の答えが残っている');

  // 最初の90日 — はじめて開く: 印もメモも空。日付は、空・ありえない年でも画面が壊れない
  await page.goto(`${base}/90days/`);
  await page.waitForSelector('#d90.js');
  const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('ms-90days')));
  assert.equal(await page.locator('#d90 input[type="checkbox"]:checked').count(), 0);
  for (const day of ['0001-01-01', '9999-12-31', '', '2027-01-08']) {
    await page.fill('#dStart', day);
    await page.dispatchEvent('#dStart', 'change');
    await t.fits(page, `着任日 ${day || '空'}`);
    assert.doesNotMatch(await page.innerText('#d90'), /NaN|Invalid|undefined/, `着任日 ${day || '空'}: 画面に計算できない値が出ている`);
  }
  await page.selectOption('#dProf', { index: 1 });
  // 印はキーボード(Space)で付く。メモと相談したいことに、HTML・絵文字・長い文を書いても字のまま
  const first = page.locator('#d90 [role="tabpanel"]:not([hidden]) input[type="checkbox"]').first();
  await first.focus();
  await page.keyboard.press('Space');
  assert.equal(await first.isChecked(), true);
  await page.locator('#d90 [role="tabpanel"]:not([hidden]) summary').first().click();
  const memo = page.locator('#d90 [role="tabpanel"]:not([hidden]) details[open] textarea').first();
  await memo.fill(`${ODD.html}${ODD.emoji}${ODD.word}`);
  await page.fill('#dAsk', ODD.long);
  await t.plain(page, '90日のメモ');
  const typed = () => page.$$eval('#d90 textarea, #dStart, #dProf', (l) => l.map((e) => e.value));
  await t.rotate(page, typed, '90日');
  await t.sizes(page, '90日(書いた後)');
  // タブは矢印キーで移れる
  await page.focus('#t-p30');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.getAttribute('#t-p60', 'aria-selected'), 'true');
  await t.fits(page, '60日');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.getAttribute('#t-p30', 'aria-selected'), 'true');
  await t.tab(page, 6, '90日');

  // 開き直す: 日付・職種・印・メモ・相談したいことが残る
  const before = await typed();
  await page.waitForFunction((n) => (JSON.parse(localStorage.getItem('ms-90days') || '{}').ask || '').length === n, ODD.long.length);
  const later = await t.again(page);
  await later.goto(`${base}/90days/`);
  await later.waitForSelector('#d90.js');
  assert.deepEqual(await later.$$eval('#d90 textarea, #dStart, #dProf', (l) => l.map((e) => e.value)), before);
  assert.equal(await later.locator('#d90 input[type="checkbox"]:checked').count(), 1);
  assert.equal((await kept()).start, '2027-01-08');
  await t.plain(later, '90日(開き直し)');

  // ダーク
  const dark = await t.open({ scheme: 'dark' });
  await dark.goto(`${base}/90days/`);
  await dark.waitForSelector('#d90.js');
  await t.readable(dark, 'ダーク(90日)');
  await dark.goto(`${base}/check/`);
  await dark.click('#diagStart');
  await dark.waitForSelector('.diag-opt');
  await t.readable(dark, 'ダーク(チェック)');

  // 端末の保存データが壊れていても(JSON でない・形が違う・巨大・保存できない・読めない)、画面が出て、入力し直せる
  await t.broken({ url: `${base}/90days/`, keys: ['ms-90days-backup'], keep: ['ms-90days'], async redo(p) {
    await p.waitForSelector('#d90.js');
    await p.fill('#dAsk', '入力し直し');
    const box = p.locator('#d90 [role="tabpanel"]:not([hidden]) input[type="checkbox"]').first();
    await box.check();
    assert.equal(await p.inputValue('#dAsk'), '入力し直し');
  } });
  await t.broken({ url: `${base}/check/`, async redo(p) {
    await p.waitForSelector('#diagStart, .diag-opt, #diagRestart');
    if (await p.locator('#diagRestart').count()) await p.click('#diagRestart');
    if (await p.locator('#diagStart').count()) await p.click('#diagStart');
    const at = await p.textContent('.diag-progress span');
    await p.click('.diag-opt >> nth=0');
    await p.waitForFunction((s) => (document.querySelector('.diag-progress span') || {}).textContent !== s, at);
  } });
});
