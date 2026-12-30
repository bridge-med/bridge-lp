// クリニックPMIクエストを、使う人の順で通す: はじめて開く → キーボードだけで答える → 戻って直す → 途中で閉じて開き直す → 結果 → もう一度 → 端末に変わった記録があるとき → 幅と向きとダーク。
// 保存の失敗・結果の並び・紙は save.e2e.cjs。node pmi-quest/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const { journey, ODD } = require('../../scripts/quality/journey.cjs');

journey('pmi-quest', async (t) => {
  const url = `${t.base}/pmi-quest/`;
  const KEY = 'pmiQuest_v1';
  const page = await t.open();
  await page.goto(url);
  const q = (n, p = page) => p.waitForFunction((k) => ((document.querySelector('.quiz-count') || {}).textContent || '').startsWith(`Q${k} `), n);
  const kept = (p = page) => p.evaluate((k) => localStorage.getItem(k), KEY);

  // はじめて開く: 続きは出ない。キーボードだけで始められる
  await page.waitForSelector('[data-action="start"]');
  assert.equal(await page.locator('[data-action="resume"]').count(), 0);
  await t.sizes(page, 'トップ');
  await t.reach(page, '[data-action="start"]', 8, 'トップ');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-action="begin"]');
  await t.sizes(page, 'ストーリー');
  await t.reach(page, '[data-action="begin"]', 8, 'ストーリー');
  await page.keyboard.press('Enter');
  await q(1);
  await t.sizes(page, '問い');

  // キーボードだけで 3 問答える。答えた後、次の問いの選択肢まで少ない Tab で届く
  for (let n = 1; n <= 3; n++) {
    await t.reach(page, '.choice', 3, `問い ${n}`);
    await page.keyboard.press(n % 2 ? 'Enter' : 'Space');
    await q(n + 1);
  }
  // 戻って直す。向きを変えても同じ問いのまま
  const before = await kept();
  await page.click('[data-action="back"]');
  await q(3);
  await t.rotate(page, () => page.textContent('.quiz-count'), '問い');
  await page.click('.choice >> nth=3');
  await q(4);
  assert.notEqual(await kept(), before, '選び直した答えに変わっていない');

  // 途中で閉じて開き直す: 続きが主ボタンで、同じ問いから続く
  const later = await t.again(page);
  await later.goto(url);
  assert.equal(await later.getAttribute('.btn-primary', 'data-action'), 'resume');
  await later.click('[data-action="resume"]');
  await q(4, later);
  for (let n = 4; n <= 10; n++) { await q(n, later); await later.click(`.choice >> nth=${n % 4}`); }

  // 結果: どの幅でもはみ出さない。読み込み直しても、続きから同じ結果が見られる
  await later.waitForSelector('.screen-result');
  const type = await later.textContent('.result-type');
  await t.sizes(later, '結果');
  await t.rotate(later, () => later.textContent('.result-type'), '結果');
  await t.tab(later, 6, '結果');
  await later.reload();
  await later.click('.btn-primary[data-action="resume"]');
  await later.waitForSelector('.screen-result');
  assert.equal(await later.textContent('.result-type'), type);

  // 端末に変わった記録があるとき: 画面が止まらず、はじめから答えられる
  for (const bad of ['{"screen":"quiz","answers":["<img src=\\"odd:\\" onerror=\\"window.__odd=1\\">",99999,-1,null]}', '{"screen":"result","answers":' + JSON.stringify(ODD.long) + '}', '{"screen":"result","answers":[]}', '[]', 'null', ODD.html]) {
    const odd = await t.open({ storage: { [KEY]: bad } });
    await odd.goto(url);
    await odd.waitForSelector('[data-action="start"]');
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
  await t.broken({ url, async redo(p) {
    await p.waitForSelector('[data-action="start"]');
    await p.click('[data-action="start"]');
    await p.click('[data-action="begin"]');
    await q(1, p);
    await p.click('.choice >> nth=0');
    await q(2, p);
  } });
});
