// やわ返を、使う人の順で通す: はじめて開く → キーボードではじめる → 空では進めない → 書く・向きを変える → 返信案 → 整える・印を付ける → 開き直す → 探す・消す → 長い入力 → 幅とダーク。
// 保存の失敗と 2 つのタブは save.e2e.cjs。node yawagaeshi/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const { journey, ODD } = require('../../scripts/quality/journey.cjs');

journey('yawagaeshi', async (t) => {
  const url = `${t.base}/yawagaeshi/`;
  const page = await t.open();
  await page.goto(url);
  const toast = (re) => page.waitForFunction((s) => new RegExp(s).test(document.getElementById('toast').textContent), re.source);
  const history = () => page.evaluate(() => JSON.parse(localStorage.getItem('yawagaeshi:v1') || '{"history":[]}').history);

  // はじめて開く: 下書きはまだない。キーボードだけで書きはじめられる
  await page.waitForSelector('[data-quick="soft"]');
  assert.equal(await page.locator('.hist').count(), 0);
  await t.sizes(page, 'ホーム');
  await t.reach(page, '[data-quick="decline"]', 12, 'ホーム');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#f-intent');

  // 空・空白だけでは進めない
  await page.click('#to-tone');
  await toast(/返したい内容/);
  await page.fill('#f-intent', ODD.blank);
  await page.click('#to-tone');
  assert.equal(await page.locator('#gen').count(), 0, '空白だけで次へ進んだ');

  // 書く。向きを変えても、ほかの画面を見て戻っても、書いた文は残る
  await page.fill('#f-orig', ODD.html);
  await page.fill('#f-intent', `今週は難しいです${ODD.emoji}${ODD.html}`);
  await page.click('[data-rel="上司"]');
  await page.click('[data-ch="LINE"]');
  const typed = () => page.$$eval('#f-orig, #f-intent, #screen button.active', (l) => l.map((e) => e.value || e.textContent));
  const before = await typed();
  await t.rotate(page, typed, '入力');
  await page.click('[data-tab="history"]');
  await page.click('[data-tab="input"]');
  assert.deepEqual(await typed(), before, 'ほかの画面を見て戻ると、書いた文が消えた');
  await t.sizes(page, '入力');

  // トーンをキーボードで選び、返信案を 3 つ作る。書いた HTML は字のまま載る
  await page.click('#to-tone');
  await t.reach(page, '[data-tone="短く"]', 12, 'トーン');
  await page.keyboard.press('Space');
  assert.equal(await page.locator('[data-tone="短く"].on').count(), 1);
  await t.sizes(page, 'トーン');
  await page.click('#gen');
  await page.waitForSelector('.sug');
  assert.equal(await page.locator('.sug').count(), 3);
  await t.plain(page, '返信案');
  assert.ok((await page.textContent('#screen')).includes('<b>太字</b>'));
  await t.sizes(page, '返信案');
  await t.tab(page, 6, '返信案');

  // 整える・印を付ける・確認へ進む
  await page.click('[data-refine="polite"] >> nth=0');
  await toast(/丁寧にしました/);
  await page.click('[data-fav] >> nth=0');
  await page.waitForSelector('.fav-btn.on');
  await page.click('[data-pick] >> nth=0');
  await page.waitForSelector('#copy-final');
  await t.plain(page, '送信前の確認');
  await t.sizes(page, '送信前の確認');
  await page.click('[data-back="result"]');
  await page.waitForSelector('.sug');

  // 開き直す: 下書きがホームと履歴に残り、印も残る
  await page.reload();
  await page.waitForSelector('.hist');
  assert.equal(await page.locator('.hist').count(), 1);
  await page.click('[data-tab="history"]');
  await page.click('.hist >> nth=0');
  await page.waitForSelector('.fav-btn.on');
  assert.equal(await page.locator('.sug').count(), 3);
  assert.equal((await history())[0].userIntent, `今週は難しいです${ODD.emoji}${ODD.html}`);

  // 長い入力: 1 万字と、切れ目のない長い語。作れて、はみ出さない
  await page.click('[data-tab="input"]');
  await page.fill('#f-orig', ODD.word);
  await page.fill('#f-intent', ODD.long);
  await page.click('#to-tone');
  await page.click('#gen');
  await page.waitForSelector('.sug');
  await t.fits(page, '1 万字の返信案');
  assert.equal((await history()).length, 2);
  await page.click('[data-tab="history"]');
  await page.waitForSelector('#hist-q');
  await t.sizes(page, '履歴');

  // 探す: 当たらない語・変わった字でも壊れない。消すと元に戻る
  await page.fill('#hist-q', ODD.html);
  assert.equal(await page.locator('.hist').count(), 1);
  await page.fill('#hist-q', 'どこにもない語');
  assert.equal(await page.locator('.hist').count(), 0);
  await t.plain(page, '履歴を探す');
  await page.fill('#hist-q', '');
  assert.equal(await page.locator('.hist').count(), 2);
  await page.click('[data-hfil="fav"]');
  assert.equal(await page.locator('.hist').count(), 1);
  await page.click('[data-hfil="all"]');

  // 消す: 確かめてから。やめれば残り、消せば次に開いても戻らない
  await page.click('.hist >> nth=0');
  page.answer = false;
  await page.click('#del-item');
  assert.equal((await history()).length, 2, 'やめたのに消えた');
  page.answer = true;
  await page.click('#del-item');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('yawagaeshi:v1')).history.length === 1);
  await page.reload();
  await page.waitForSelector('.hist');
  assert.equal(await page.locator('.hist').count(), 1);

  // ダーク
  const dark = await t.open({ scheme: 'dark' });
  await dark.goto(url);
  await dark.waitForSelector('[data-quick="soft"]');
  await t.readable(dark, 'ダーク(ホーム)');
  await dark.click('[data-quick="soft"]');
  await dark.fill('#f-intent', '明日は休みます');
  await t.readable(dark, 'ダーク(入力)');

  // 端末の保存データが壊れていても(JSON でない・形が違う・巨大・保存できない・読めない)、画面が出て、入力し直せる
  await t.broken({ url, keys: ['yawagaeshi:provider', 'yawagaeshi:endpoint'], keep: ['yawagaeshi:v1'], async redo(p) {
    await p.click('[data-quick="soft"]');
    await p.fill('#f-intent', '入力し直し');
    await p.click('#to-tone');
    await p.click('#gen');
    await p.waitForSelector('.sug');
  } });
});
