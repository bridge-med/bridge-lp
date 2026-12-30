// BRIDGE Compass を、使う人の順で通す: はじめて開く → キーボードで答える → 戻って直す → 途中で読み込み直す → 選べる数 → 自由に書く欄(空・変わった字・長い文)→ 結果 → やり直す → 幅と向きとダーク。
// 判定の中身は engine.test.mjs、コピーの失敗は copy.e2e.cjs。node compass/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const { journey, ODD } = require('../../scripts/quality/journey.cjs');

journey('compass', async (t) => {
  const url = `${t.base}/compass/`;
  const page = await t.open();
  await page.goto(url);
  const state = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('bridge-compass') || '{}'));
  const step = (id) => page.waitForFunction((s) => (JSON.parse(sessionStorage.getItem('bridge-compass') || '{}').step === s) && !!document.querySelector('.cp-q-h'), id);
  const pick = async (n = 0) => { await page.click(`.cp-opt >> nth=${n}`); };

  // はじめて開く。キーボードだけで始め、職種を選べる
  await page.waitForSelector('#cpStart:not([disabled])');
  await t.sizes(page, '入口');
  await t.reach(page, '#cpStart', 12, '入口');
  await page.keyboard.press('Enter');
  await step('profession');
  await t.reach(page, '.cp-opt[data-opt="nurse"]', 12, '職種');
  await page.keyboard.press('Enter');
  await step('q1');
  assert.equal((await state()).answers.profession, 'nurse');
  await t.sizes(page, '質問');

  // 戻って直す: 前の答えに印が残っていて、選び直せる
  await pick(1);
  await step('q2');
  await page.click('[data-act="back"]');
  await step('q1');
  assert.equal(await page.getAttribute('.cp-opt >> nth=1', 'aria-checked'), 'true', '戻ると、前の答えの印が消えている');
  await pick(0);
  await step('q2');
  assert.equal((await state()).answers.q1, await page.evaluate(() => window.COMPASS_DATA.QUESTIONS[0].options[0].id));

  // 途中で読み込み直しても、同じ問いから続けられる
  await page.reload();
  await step('q2');
  await pick();
  await step('q3');
  await pick();
  await step('q4');

  // いくつか選ぶ問い: 選ぶまで進めない。3 つ目は入らない。Space でも選べる
  assert.equal(await page.isDisabled('[data-act="next"]'), true);
  await page.focus('.cp-opt >> nth=0');
  await page.keyboard.press('Space');
  await pick(1);
  await pick(2);
  assert.equal((await state()).answers.q4.length <= 2, true, '最大 2 つの問いで 3 つ入った');
  assert.equal(await page.locator('.cp-opt[aria-checked="true"]').count(), 2);
  await t.rotate(page, () => page.$$eval('.cp-opt', (l) => l.map((e) => e.getAttribute('aria-checked'))), '選ぶ問い');
  await page.click('[data-act="next"]');
  await step('q5');
  await pick(); await page.click('[data-act="next"]');
  await step('q6');
  await pick();
  await step('q7');
  await pick(0); await pick(1); await page.click('[data-act="next"]');
  await step('q8');
  await pick();
  await step('q9');

  // 自由に書く欄: 空のまま飛ばせる。HTML や絵文字や長い文を書いても、字のまま扱い、300 字を超えて持たない
  const area = page.locator('main textarea');
  assert.equal(await area.getAttribute('maxlength'), '300');
  await area.fill(`${ODD.html}${ODD.emoji}`);
  await t.rotate(page, () => area.inputValue(), '書く欄');
  await t.tab(page, 3, '書く欄');
  await page.click('[data-act="next"]');
  await step('q10');
  await page.locator('main textarea').fill(ODD.long);
  await t.sizes(page, '長い文を書いた欄');
  await page.click('[data-act="next"]');

  // 結果: 書いた HTML は要素にならず、どの幅でもはみ出さない。読み込み直しても結果のまま
  await page.waitForSelector('[data-act="share"]');
  const a = (await state()).answers;
  assert.ok(a.q9.includes('<b>太字</b>'));
  assert.ok(a.q10.length <= 300, `300 字までの欄に ${a.q10.length} 字が残った`);
  await t.plain(page, '結果');
  await t.sizes(page, '結果');
  await t.tab(page, 6, '結果');
  await page.reload();
  await page.waitForSelector('[data-act="share"]');
  await t.plain(page, '結果(読み込み直し)');

  // やり直す: 確かめてから。受ければ最初に戻り、答えは残らない
  await page.click('[data-act="restart"]');
  await step('profession');
  assert.equal(page.asks.length, 1);
  assert.deepEqual((await state()).answers, {});

  // 飛ばして進んでも結果が出る(書く欄を 2 つとも空のまま)
  await page.evaluate(() => {
    const a = { profession: window.COMPASS_DATA.PROFESSIONS[0].id };
    window.COMPASS_DATA.QUESTIONS.forEach((q) => { if (q.type !== 'text') a[q.id] = q.type === 'multi' ? [q.options[0].id] : q.options[0].id; });
    sessionStorage.setItem('bridge-compass', JSON.stringify({ step: 'q9', answers: a }));
  });
  await page.reload();
  await step('q9');
  await page.click('[data-act="skip"]');
  await step('q10');
  await page.click('[data-act="next"]');
  await page.waitForSelector('[data-act="share"]');

  // ダーク
  const dark = await t.open({ scheme: 'dark' });
  await dark.goto(url);
  await dark.waitForSelector('#cpStart:not([disabled])');
  assert.equal(await dark.getAttribute('html', 'data-theme'), 'dark');
  await t.readable(dark, 'ダーク(入口)');
  await dark.click('#cpStart');
  await dark.waitForSelector('.cp-opt');
  await t.readable(dark, 'ダーク(質問)');

  // 端末の保存データが壊れていても(JSON でない・形が違う・巨大・保存できない・読めない)、画面が出て、入力し直せる
  await t.broken({ url, session: ['bridge-compass', 'bridge-compass-ev'], async redo(p) {
    const heading = () => p.locator('.cp-q-h').textContent();
    await p.waitForSelector('#cpStart:not([disabled]):visible, .cp-opt:visible');
    if (await p.isVisible('#cpStart')) await p.click('#cpStart');
    await p.waitForSelector('.cp-opt');
    const before = await heading();
    await p.click('.cp-opt >> nth=0');
    await p.waitForFunction((s) => document.querySelector('.cp-q-h') && document.querySelector('.cp-q-h').textContent !== s, before);
  } });
});
