// 経験の棚卸しを、使う人の順で通す: はじめて開く → キーボードで職種を選ぶ → 書く・あとで書く・戻って直す → 変わった入力・長い文 → 材料 → 結果(職務経歴書・面接)→ 開き直す → やり直す → 幅と向きとダーク。
// 保存の失敗・2 つのタブ・読めないデータは save.e2e.cjs。node tanaoroshi/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const { journey, ODD } = require('../../scripts/quality/journey.cjs');

journey('tanaoroshi', async (t) => {
  const url = `${t.base}/tanaoroshi/`;
  const page = await t.open();
  await page.goto(url);
  const on = (id, p = page) => p.waitForSelector(`#view-${id}.on`);
  const fields = () => page.$$eval('#f-scene, #f-action, #f-change', (l) => l.map((e) => e.value));

  // はじめて開く: 「つづきから」は出ない。キーボードだけで職種を選び、最初の質問へ
  await on('intro');
  assert.equal(await page.isVisible('#intro-continue'), false);
  await t.sizes(page, '入口');
  await t.reach(page, '#intro-start', 8, '入口');
  await page.keyboard.press('Enter');
  await on('role');
  await t.sizes(page, '職種');
  await t.reach(page, '.role-item', 8, '職種');
  await page.keyboard.press('Enter');
  await on('quest');
  const q1 = await page.textContent('#quest-q');

  // 書く: HTML・絵文字・全角の数・切れ目のない長い語。向きを変えても残る。Tab で 3 つの欄を順に回れる
  await page.fill('#f-scene', `${ODD.html} ${ODD.emoji}`);
  await page.fill('#f-action', `${ODD.word} を整理した`);
  await page.fill('#f-change', `待ち時間が ${ODD.wide} 分から ${ODD.minus} 分に`);
  await t.rotate(page, fields, '質問');
  await page.focus('#f-scene');
  assert.deepEqual((await t.tab(page, 2, '質問')).map((s) => s.split(' ')[0]), ['textarea#f-action', 'textarea#f-change']);
  await t.sizes(page, '質問(書いた後)');
  const first = await fields();
  await page.click('#quest-next');
  await page.waitForFunction((q) => document.getElementById('quest-q').textContent !== q, q1);

  // 空のまま次へ進める(書けない問いは飛ばせる)。あとで書く。戻ると、書いた文が残っている
  assert.deepEqual(await fields(), ['', '', '']);
  const q2 = await page.textContent('#quest-q');
  await page.click('#quest-later');
  await page.waitForFunction((q) => document.getElementById('quest-q').textContent !== q, q2);
  await page.fill('#f-scene', ODD.long);
  await page.fill('#f-action', ODD.blank);
  await t.fits(page, '1 万字を書いた質問');
  await page.click('#quest-prev');
  await page.waitForFunction((q) => document.getElementById('quest-q').textContent === q, q2);
  await page.click('#quest-prev');
  await page.waitForFunction((q) => document.getElementById('quest-q').textContent === q, q1);
  assert.deepEqual(await fields(), first, '戻ると、書いた文が変わっている');
  // 直す
  await page.fill('#f-action', '申し送りの型を作った');
  await page.click('#quest-next');
  await page.waitForFunction((q) => document.getElementById('quest-q').textContent === q, q2);

  // 材料と結果: 書いた HTML は字のまま。どの幅でもはみ出さない
  await page.click('#quest-to-materials');
  await on('materials');
  await t.plain(page, '材料');
  assert.ok((await page.textContent('#mat-list')).includes('申し送りの型を作った'));
  await t.sizes(page, '材料');
  await page.click('#mat-output');
  await on('output');
  await t.plain(page, '結果');
  const resume = await page.textContent('#out-text');
  assert.ok(resume.includes('申し送りの型を作った') && resume.includes('<b>太字</b>'), '結果に、書いた文が字のまま入っていない');
  await t.sizes(page, '結果(職務経歴書)');
  await page.focus('#out-tab-resume');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  assert.equal(await page.getAttribute('#out-tab-interview', 'class'), 'on', 'キーボードで面接の側へ切り替えられない');
  assert.ok((await page.textContent('#out-text')).includes('申し送りの型を作った'));
  await t.sizes(page, '結果(面接)');
  await t.tab(page, 4, '結果');

  // 開き直す: 「つづきから」が出て、書いた文が残っている
  const later = await t.again(page);
  await later.goto(url);
  await on('intro', later);
  assert.equal(await later.isVisible('#intro-continue'), true);
  await later.click('#intro-continue');
  await later.waitForSelector('#view-quest.on, #view-materials.on, #view-output.on');
  const kept = await later.evaluate(() => Object.keys(localStorage).filter((k) => /tanaoroshi/.test(k)).map((k) => localStorage.getItem(k)).join(''));
  assert.ok(kept.includes('申し送りの型を作った') && kept.includes(ODD.long.slice(0, 50)), '開き直すと、書いた文が端末に残っていない');

  // やり直す: 確かめてから。やめれば残り、受ければ次に開いても戻らない
  await later.goto(url);
  later.answer = false;
  await later.click('#intro-restart');
  assert.equal(later.asks.length, 1);
  assert.equal(await later.isVisible('#intro-continue'), true, 'やめたのに消えた');
  later.answer = true;
  await later.click('#intro-restart');
  await later.reload();
  await on('intro', later);
  assert.equal(await later.isVisible('#intro-continue'), false);

  // ダーク
  const dark = await t.open({ scheme: 'dark' });
  await dark.goto(url);
  await t.readable(dark, 'ダーク(入口)');
  await dark.click('#intro-start');
  await dark.click('.role-item >> nth=0');
  await dark.fill('#f-scene', '夜勤の申し送り');
  await t.readable(dark, 'ダーク(質問)');

  // 端末の保存データが壊れていても(JSON でない・形が違う・巨大・保存できない・読めない)、画面が出て、入力し直せる
  await t.broken({ url, keys: ['tanaoroshi_v1_broken', 'tanaoroshi_v1.seen'], keep: ['tanaoroshi_v1'], async redo(p) {
    await p.click('#intro-start:visible, #intro-continue:visible');
    await p.waitForSelector('#view-role.on, #view-quest.on');
    if (await p.isVisible('#view-role')) await p.click('.role-item >> nth=0');
    await p.waitForSelector('#view-quest.on');
    await p.fill('#f-scene', '入力し直し');
    assert.equal(await p.inputValue('#f-scene'), '入力し直し');
  } });
});
