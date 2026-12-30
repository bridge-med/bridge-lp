// ごきげん回復ガチャを、使う人の順で通す: はじめて開く → キーボードで状態を選んで回す → やってみた・お気に入り → 履歴・図鑑・設定 → カプセルを使い切る → 開き直す → リセット → 端末に変わった記録があるとき → 幅と向きとダーク。
// 保存の失敗と設定の切り替えは save.e2e.cjs。node gokigen-gacha/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const { journey, ODD } = require('../../scripts/quality/journey.cjs');

journey('gokigen-gacha', async (t) => {
  const url = `${t.base}/gokigen-gacha/`;
  const KEY = 'gokigenGacha:v1';
  const page = await t.open();
  await page.goto(url);
  const data = (p = page) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}'), KEY);
  const tab = async (id, p = page) => { await p.click(`.tab-btn[data-tab="${id}"]`); await p.waitForSelector(`.tab-btn.active[data-tab="${id}"]`); };

  // はじめて開く: 履歴もお気に入りもない。どの画面も、空のまま開ける
  await page.waitForSelector('[data-action="go-select"]');
  await t.sizes(page, 'ホーム(はじめて)');
  for (const id of ['history', 'favorites', 'dex', 'settings', 'home']) { await tab(id); await t.fits(page, `${id}(空)`); }

  // キーボードだけで: 状態を選ぶ → 選ぶまで「この状態で回す」は押せない → Space で選ぶ → Enter で回す
  await t.reach(page, '[data-action="go-select"]', 10, 'ホーム');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-action="pick-state"]');
  assert.equal(await page.isDisabled('[data-action="spin-with-state"]'), true);
  await t.sizes(page, '状態を選ぶ');
  await t.reach(page, '[data-state="tired"]', 6, '状態を選ぶ');
  await page.keyboard.press('Space');
  await page.waitForSelector('[data-state="tired"][aria-pressed="true"]');
  await t.rotate(page, () => page.$$eval('[data-action="pick-state"]', (l) => l.map((e) => e.getAttribute('aria-pressed'))), '状態を選ぶ');
  await page.focus('[data-action="spin-with-state"]');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-action="did-it"]');
  await t.sizes(page, 'カード');
  await t.tab(page, 4, 'カード');

  // やってみた → 履歴に残る。お気に入りに入れる
  await page.click('[data-action="toggle-fav"]');
  await page.click('[data-action="did-it"]');
  await page.waitForSelector('[data-action="spin-again"]');
  await t.sizes(page, 'やってみた後');
  let d = await data();
  assert.equal(d.history.length, 1);
  assert.equal(d.history[0].stateId, 'tired');
  assert.equal(d.favorites.length, 1);
  await page.click('[data-action="go-home"]');
  await page.waitForSelector('[data-action="go-select"]');
  for (const id of ['history', 'favorites', 'dex']) { await tab(id); await t.sizes(page, `${id}(1 枚)`); }
  await page.click('[data-action="open-dex-card"] >> nth=0');
  await page.waitForSelector('[data-action="toggle-fav"]');
  await t.fits(page, '図鑑のカード');

  // カプセルが残り 1 個のとき: 引くと空になり、引くボタンが押せなくなる(押せるのに何も起きない、にならない)
  await page.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.capsules.count = 1; localStorage.setItem(k, JSON.stringify(s)); }, KEY);
  await page.reload();
  await page.click('[data-action="spin-now"]');
  await page.waitForSelector('[data-action="did-it"]');
  assert.equal((await data()).capsules.count, 0);
  assert.equal(await page.locator('[data-action="respin"]:not([disabled]), [data-action="not-now"]:not([disabled])').count(), 0, 'カプセルがないのに、まだ引ける');
  await t.sizes(page, 'カプセルが空');
  await page.locator('[data-action="go-home"]').first().click();
  await page.waitForSelector('[data-action="go-select"]');
  assert.equal(await page.isDisabled('[data-action="go-select"]'), true);

  // 設定: Space で切り替わり、開き直しても残る。履歴とお気に入りも残る
  await tab('settings');
  await page.focus('[data-key="sound"]');
  await page.keyboard.press('Space');
  await page.waitForSelector('[data-key="sound"][aria-checked="false"]');
  await t.sizes(page, '設定');
  const later = await t.again(page);
  await later.goto(url);
  await tab('settings', later);
  assert.equal(await later.getAttribute('[data-key="sound"]', 'aria-checked'), 'false');
  d = await data(later);
  assert.equal(d.history.length, 1);
  assert.equal(d.favorites.length, 1);

  // リセット: 確かめてから。やめれば残り、受ければ空になる
  later.answer = false;
  await later.click('[data-action="reset-data"]');
  assert.equal(later.asks.length, 1);
  assert.equal((await data(later)).history.length, 1, 'やめたのに消えた');
  later.answer = true;
  await later.click('[data-action="reset-data"]');
  await later.waitForFunction((k) => !(JSON.parse(localStorage.getItem(k) || '{}').history || []).length, KEY);

  // 端末に変わった記録があるとき(もうないカード・HTML・負の数・巨大な数・1 万字): 画面が止まらず、字のまま扱う
  const html = '<img src="odd:" onerror="window.__odd=1">';
  for (const bad of [
    { history: [{ id: html, cardId: 'c999', stateId: html, at: 'いつか' }, null, 5], favorites: [html, 'c999', null], discovered: [html], recent: [html], capsules: { day: html, count: -5 }, dailyFree: { day: 1, used: 'yes' }, settings: { showPote: html } },
    { history: ODD.long, favorites: {}, discovered: 99999999999999999999, capsules: { day: '2026-12-27', count: 99999999999999999999 }, settings: null },
    { history: [{ id: 'h1', cardId: 'c51', stateId: null, at: '9999-99-99T99:99:99Z' }], capsules: null, dailyFree: null },
    [],
  ]) {
    const odd = await t.open({ storage: { [KEY]: JSON.stringify(bad) } });
    await odd.goto(url);
    await odd.waitForSelector('[data-action="go-select"]');
    for (const id of ['history', 'favorites', 'dex', 'settings', 'home']) {
      await tab(id, odd);
      await t.plain(odd, `変わった記録(${id})`);
      await t.fits(odd, `変わった記録(${id})`);
      assert.doesNotMatch(await odd.innerText('#screen'), /NaN|undefined|Invalid Date/, `変わった記録(${id})`);
    }
    await odd.context().close();
  }

  // ダーク
  const dark = await t.open({ scheme: 'dark' });
  await dark.goto(url);
  await dark.waitForSelector('[data-action="go-select"]');
  await t.readable(dark, 'ダーク(ホーム)');
  await dark.click('[data-action="go-select"]');
  await t.readable(dark, 'ダーク(状態を選ぶ)');

  // 日時の読めない記録は並べないが、原文の控えを置く
  const raw = JSON.stringify({ history: [{ id: 'h_1', cardId: 'x', at: '9999-99-99' }] });
  const odd = await t.open({ storage: { [KEY]: raw } });
  await odd.goto(url);
  await odd.waitForSelector('[data-action="go-select"]');
  assert.equal(await odd.evaluate((k) => localStorage.getItem(k + ':bak'), KEY), raw);

  // 端末の保存データが壊れていても(JSON でない・形が違う・巨大・保存できない・読めない)、画面が出て、入力し直せる
  await t.broken({ url, keep: [KEY], async redo(p) {
    await p.click('.tab-btn[data-tab="home"]');
    await p.waitForSelector('[data-action="go-select"]');
    if (await p.isDisabled('[data-action="go-select"]')) return; // 引き直した回で、カプセルを使い切っている
    await p.click('[data-action="go-select"]');
    await p.click('[data-state="tired"]');
    await p.click('[data-action="spin-with-state"]');
    await p.click('[data-action="did-it"]');
    await p.waitForSelector('[data-action="spin-again"]');
  } });
});
