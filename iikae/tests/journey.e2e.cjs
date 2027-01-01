// 現場のことば 言いかえ帳を、使う人の順で通す: はじめて開く → キーボードで探す・絞る・開く・あつめる → あつめた言葉 → 開き直す → 外す → 端末に変わった記録があるとき → 幅と向きとダーク。
// 保存の失敗・2 つのタブ・読めないデータは save.e2e.cjs。node iikae/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const { journey, ODD } = require('../../scripts/quality/journey.cjs');

journey('iikae', async (t) => {
  const url = `${t.base}/iikae/`;
  const page = await t.open();
  await page.goto(url);
  const on = (id, p = page) => p.waitForSelector(`#view-${id}.on`);
  const saved = (p = page) => p.evaluate(() => (JSON.parse(localStorage.getItem('kotoba_v1') || '{"saved":[]}').saved));
  const rows = () => page.locator('#word-list .word-toggle').count();

  // はじめて開く: キーボードだけで一覧へ
  await on('intro');
  await t.sizes(page, '入口');
  await t.reach(page, '#intro-start', 8, '入口');
  await page.keyboard.press('Enter');
  await on('list');
  const all = await rows();
  assert.ok(all > 20, '言葉の一覧が出ていない');
  await t.sizes(page, '一覧');

  // あつめる前の「あつめた言葉」は、空であることが分かる
  await page.click('#to-saved');
  await on('saved');
  assert.equal(await page.locator('#saved-list .word-toggle, #saved-list .mat, #saved-list li').count(), 0);
  assert.ok((await page.innerText('#view-saved')).trim().length > 10, '空のとき、何も書いていない');
  await t.fits(page, 'あつめた言葉(空)');
  await page.click('#saved-back');
  await on('list');

  // 絞る(Space)。場面と職種を重ねても、数と行が合う。向きを変えても絞り込みは残る
  await t.reach(page, '[data-cat="risk"]', 12, '絞り込み');
  await page.keyboard.press('Space');
  assert.equal(await page.getAttribute('[data-cat="risk"]', 'aria-pressed'), 'true');
  const risk = await rows();
  assert.ok(risk > 0 && risk < all);
  await page.click('[data-role="clerk"]');
  const both = await rows();
  assert.ok(both <= risk);
  assert.match(await page.textContent('#list-count'), new RegExp(`${both}`));
  await t.rotate(page, () => page.$$eval('.chip[aria-pressed="true"]', (l) => l.map((e) => e.textContent)), '絞り込み');
  await page.click('[data-cat="all"]');
  await page.click('[data-role="all"]');
  assert.equal(await rows(), all);

  // 開く(Enter)と、言いかえの説明が出る。星(Space)であつめる
  await page.focus('.word-toggle >> nth=0');
  await page.keyboard.press('Enter');
  assert.equal(await page.getAttribute('.word-toggle >> nth=0', 'aria-expanded'), 'true');
  await t.sizes(page, '開いた言葉');
  await t.tab(page, 1, '開いた言葉');
  await page.focus('.word-star >> nth=0');
  await page.keyboard.press('Space');
  await page.click('.word-star >> nth=3');
  assert.equal((await saved()).length, 2);
  await page.click('#to-saved');
  await on('saved');
  await t.sizes(page, 'あつめた言葉');
  await t.tab(page, 4, 'あつめた言葉');

  // 開き直す: あつめた言葉が残り、一覧の星も付いたまま。外すと減る
  const later = await t.again(page);
  await later.goto(url);
  await later.click('#intro-start');
  await on('list', later);
  assert.equal(await later.locator('.word-star[aria-pressed="true"]').count(), 2);
  await later.click('.word-star[aria-pressed="true"] >> nth=0');
  assert.equal((await saved(later)).length, 1);

  // 端末に変わった記録があるとき(前の版の言葉・HTML・数・1 万字): 画面が止まらず、字のまま扱う
  const odd = await t.open({ storage: { kotoba_v1: JSON.stringify({ saved: [ODD.html, 'もう一覧にない言葉', 12345, null, ODD.long, '体交してただけ'] }) } });
  await odd.goto(url);
  await odd.click('#intro-start');
  await on('list', odd);
  assert.equal(await odd.locator('.word-star[aria-pressed="true"]').count(), 1);
  await odd.click('#to-saved');
  await on('saved', odd);
  await t.plain(odd, '変わった記録');
  await t.fits(odd, '変わった記録');

  // ダーク
  const dark = await t.open({ scheme: 'dark' });
  await dark.goto(url);
  await t.readable(dark, 'ダーク(入口)');
  await dark.click('#intro-start');
  await dark.click('.word-toggle >> nth=0');
  await t.readable(dark, 'ダーク(一覧)');

  // 端末の保存データが壊れていても(JSON でない・形が違う・巨大・保存できない・読めない)、画面が出て、入力し直せる
  await t.broken({ url, keep: ['kotoba_v1'], async redo(p) {
    await p.click('#intro-start');
    const star = p.locator('.word-star >> nth=0'), was = await star.getAttribute('aria-pressed');
    await star.click();
    assert.notEqual(await p.getAttribute('.word-star >> nth=0', 'aria-pressed'), was, '星を押しても変わらない');
  } });
});
