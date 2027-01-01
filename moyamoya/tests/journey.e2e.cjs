// 職場モヤモヤ診断を、使う人の順で通す: はじめて開く → キーボードだけで答える → 戻って直す → 途中で閉じて開き直す → 結果 → 読み込み直す → 端末に変わった記録があるとき → 幅と向きとダーク。
// 二度押し・結果の並び・印刷は flow.e2e.cjs。node moyamoya/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const { journey, ODD } = require('../../scripts/quality/journey.cjs');

journey('moyamoya', async (t) => {
  const url = `${t.base}/moyamoya/`;
  const KEY = 'moyamoyaShindan_v1';
  const page = await t.open();
  await page.goto(url);
  const q = (n, p = page) => p.waitForFunction((k) => (document.querySelector('.quiz-count') || {}).textContent.startsWith(`Q${k} `), n);
  const answers = (p = page) => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || '{"answers":[]}').answers), KEY);

  // はじめて開く: 「つづきから」は出ない。キーボードだけで始められる
  await page.waitForSelector('[data-action="start"]');
  assert.equal(await page.locator('[data-action="resume"]').count(), 0);
  await t.sizes(page, 'トップ');
  await t.reach(page, '[data-action="start"]', 6, 'トップ');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-action="begin"]');
  await t.reach(page, '[data-action="begin"]', 6, '説明');
  await page.keyboard.press('Enter');
  await q(1);
  await t.sizes(page, '問い');

  // キーボードだけで 3 問答える。答えた後、次の問いの選択肢まで少ない Tab で届く(毎回ページの先頭からにならない)
  for (let n = 1; n <= 3; n++) {
    await t.reach(page, '.choice', 3, `問い ${n}`);
    await page.keyboard.press(n % 2 ? 'Enter' : 'Space');
    await q(n + 1);
  }
  assert.equal((await answers()).length, 3);

  // 戻って直す: 前の問いへ戻り、別の答えを選ぶと、その答えに置き換わる
  const third = (await answers())[2];
  await page.click('[data-action="back"]');
  await q(3);
  await t.rotate(page, () => page.textContent('.quiz-count'), '問い');
  await page.click('.choice >> nth=2');
  await q(4);
  const now = await answers();
  assert.equal(now.length, 3);
  assert.notDeepEqual(now[2], third, '選び直した答えに変わっていない');

  // 途中で閉じて開き直す: 「続きから」が出て、同じ問いから続く。「はじめから」は確かめてから
  const later = await t.again(page);
  await later.goto(url);
  assert.match(await later.textContent('[data-action="resume"]'), /3問回答済み/);
  later.answer = false;
  await later.click('[data-action="start"]');
  await later.click('[data-action="begin"]');
  assert.equal(later.asks.length, 1);
  assert.equal((await answers(later)).length, 3, 'やめたのに、途中の答えが消えた');
  await later.click('[data-action="home"]');
  await later.click('[data-action="resume"]');
  await q(4, later);
  while (await later.locator('.choice').count()) {
    const at = await later.textContent('.quiz-count');
    await later.click('.choice >> nth=1');
    await later.waitForFunction((s) => !document.querySelector('.quiz-count') || document.querySelector('.quiz-count').textContent !== s, at);
  }

  // 結果: どの幅でもはみ出さない。読み込み直しても結果のまま。途中の記録は残さない
  await later.waitForSelector('.screen-result');
  await t.sizes(later, '結果');
  await t.rotate(later, () => later.textContent('.result-hero'), '結果');
  await t.tab(later, 6, '結果');
  await later.reload();
  await later.waitForSelector('.screen-result');
  assert.equal(await later.evaluate((k) => localStorage.getItem(k), KEY), null, '終わったのに、途中の記録が残っている');

  // 端末に変わった記録があるとき: 画面が止まらず、はじめから答えられる
  for (const bad of ['{"answers":["<img src=\\"odd:\\" onerror=\\"window.__odd=1\\">",99999,-1,null]}', '{"answers":' + JSON.stringify(ODD.long) + '}', '[]', 'null', '{"answers":[{"type":"nope"}]}', ODD.html]) {
    const odd = await t.open({ storage: { [KEY]: bad } });
    await odd.goto(url);
    await odd.waitForSelector('[data-action="start"]');
    odd.answer = true;
    await odd.click('[data-action="start"]');
    await odd.click('[data-action="begin"]');
    await q(1, odd);
    await t.plain(odd, '変わった記録');
    await odd.context().close();
  }

  // ダーク
  const dark = await t.open({ scheme: 'dark' });
  await dark.goto(url);
  await t.readable(dark, 'ダーク(トップ)');
  await dark.click('[data-action="start"]');
  await dark.click('[data-action="begin"]');
  await t.readable(dark, 'ダーク(問い)');

  // 端末の保存データが壊れていても(JSON でない・形が違う・巨大・保存できない・読めない)、画面が出て、入力し直せる
  await t.broken({ url, session: ['moyamoyaShindan_result'], async redo(p) {
    await p.waitForSelector('[data-action="start"], .screen-result');
    if (await p.locator('.screen-result').count()) return;
    await p.click('[data-action="start"]');
    await p.click('[data-action="begin"]');
    await q(1, p);
    await p.click('.choice >> nth=0');
    await q(2, p);
  } });
});
