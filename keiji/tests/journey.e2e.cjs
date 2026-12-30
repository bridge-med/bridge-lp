// 掲示じたくを、使う人の順で通す: はじめて開く → キーボードで選ぶ → 空のまま進めない → 埋める → 直す → 開き直す → 変わった入力・長い入力 → 幅と向きとダーク。
// 保存の失敗と 2 つのタブは save.e2e.cjs。node keiji/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const { journey, ODD } = require('../../scripts/quality/journey.cjs');

journey('keiji', async (t) => {
  const url = `${t.base}/keiji/`;
  const page = await t.open();
  await page.goto(url);
  const on = (id) => page.waitForSelector(`#view-${id}.on`);

  // はじめて開く: 種類を選ぶ画面。キーボードだけで種類を選べる
  await on('select');
  await t.sizes(page, '種類を選ぶ');
  await t.reach(page, '.type-card', 10, '種類を選ぶ');
  await page.keyboard.press('Enter');
  await on('form');
  assert.equal(await page.textContent('#form-title'), '臨時休診');
  await t.tab(page, 6, '埋める画面');

  // 空のままでは進まない(必須の欄で止まる)
  await page.click('button[type="submit"]');
  assert.equal(await page.locator('#view-form.on').count(), 1, '必須が空のまま、できあがりへ進んだ');
  await page.fill('#f-_facility', ODD.blank);
  await page.fill('#f-date', '2027-02-03');
  await page.fill('#f-_facility', '');

  // 埋める。名前に HTML や絵文字を書いても、字のまま載る
  await page.fill('#f-_facility', ODD.html);
  await page.fill('#f-_signer', ODD.emoji);
  await page.selectOption('#f-reason', '__custom__');
  await page.fill('#f-reason-custom', ODD.wide);
  await t.rotate(page, () => page.$$eval('#form-fields input, #form-fields select', (l) => l.map((e) => e.value)), '埋める画面');
  await page.click('button[type="submit"]');
  await on('output');
  await t.plain(page, 'できあがり');
  assert.match(await page.textContent('#poster'), /2月3日/);
  assert.ok((await page.textContent('.poster-foot')).includes('<b>太字</b>'), '名前が字のまま載っていない');
  assert.ok((await page.textContent('#poster')).includes(ODD.wide));
  await t.sizes(page, 'できあがり(掲示)');
  await page.click('.tab-btn[data-tab="web"]');
  assert.ok((await page.textContent('#web-text')).includes(ODD.wide));
  await t.sizes(page, 'できあがり(HP・SNS)');
  await t.tab(page, 3, 'できあがり');

  // 直す: 戻ると入力が残っていて、直した内容ができあがりに出る
  await page.click('#out-edit');
  await on('form');
  assert.equal(await page.inputValue('#f-_facility'), ODD.html);
  await page.fill('#f-_facility', 'てすと内科クリニック');
  await page.fill('#f-_signer', '院長');
  await page.click('button[type="submit"]');
  await on('output');
  assert.equal(await page.textContent('.poster-foot'), 'てすと内科クリニック院長');
  // 端末の「戻る」で、ひとつ前の画面へ。入力は残る
  await page.goBack();
  await on('form');
  assert.equal(await page.inputValue('#f-date'), '2027-02-03');

  // 開き直す(再読み込み・別の日に開く): 同じ種類を選ぶと、入力が残っている。ほかの種類でも施設の名前は使い回す
  await page.reload();
  await on('select');
  await page.click('.type-card >> nth=0');
  assert.deepEqual(await page.$$eval('#f-date, #f-reason-custom, #f-_facility, #f-_signer', (l) => l.map((e) => e.value)), ['2027-02-03', ODD.wide, 'てすと内科クリニック', '院長']);
  const later = await t.again(page);
  await later.goto(url);
  await later.click('.type-card >> nth=6');
  assert.equal(await later.inputValue('#f-_facility'), 'てすと内科クリニック');

  // 長い入力: 1 万字は 2 枚になると知らせ、画面は崩れない。切れ目のない長い語(URL など)でも、紙の外へ出ない
  await later.fill('#f-title', '駐車場工事のお知らせ');
  await later.fill('#f-body', ODD.long);
  await later.click('button[type="submit"]');
  await later.waitForSelector('#view-output.on');
  assert.equal(await later.isVisible('#fit-warn'), true, '1 枚に入らないことを知らせていない');
  await t.fits(later, '1 万字の掲示');
  // 開いて最初に 3 万字を入れても、画面が長く止まらない(直す前は十数秒から 1 分。手元では 1 秒未満)。文は切らない
  const first = await t.open();
  await first.goto(url);
  await first.click('.type-card >> nth=6');
  await first.fill('#f-_facility', 'てすと内科クリニック');
  await first.fill('#f-title', 'お知らせ');
  await first.fill('#f-body', ODD.long.repeat(3));
  const began = Date.now();
  await first.click('button[type="submit"]');
  await first.waitForSelector('#view-output.on', { timeout: 120000 });
  await first.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r))));
  assert.ok(Date.now() - began < 5000, `3 万字の掲示ができるまで ${Date.now() - began}ms`);
  assert.equal((await first.textContent('#poster .poster-body')).length, 30000, '長い文が切られた');
  await first.context().close();
  await later.click('#out-edit');
  await later.fill('#f-title', ODD.word);
  await later.fill('#f-body', `予約はこちら ${ODD.word}`);
  await later.fill('#f-_signer', ODD.word);
  await later.click('button[type="submit"]');
  await later.waitForSelector('#view-output.on');
  await t.sizes(later, '切れ目のない長い語の掲示');
  assert.equal(await later.evaluate(() => { const p = document.getElementById('poster'); return p.scrollWidth - p.clientWidth; }) <= 1, true, '長い語が紙の外へ出る');
  await later.click('.tab-btn[data-tab="web"]');
  await t.fits(later, '切れ目のない長い語(HP・SNS)');
  // 入力を消すと、次に開いても戻らない
  await later.click('#out-edit');
  await later.click('#form-clear');
  assert.equal(await later.inputValue('#f-body'), '');
  await later.reload();
  await later.click('.type-card >> nth=6');
  assert.equal(await later.inputValue('#f-body'), '');

  // ダーク: 端末の設定に従い、字が読める。切り替えは次に開いても残る
  const dark = await t.open({ scheme: 'dark' });
  await dark.goto(url);
  assert.equal(await dark.getAttribute('html', 'data-theme'), 'dark');
  await t.readable(dark, 'ダーク(種類を選ぶ)');
  await dark.click('.type-card >> nth=2');
  await t.readable(dark, 'ダーク(埋める)');
  await dark.click('#themeBtn');
  await dark.reload();
  assert.equal(await dark.getAttribute('html', 'data-theme'), 'light');

  // 端末の保存データが壊れていても(JSON でない・形が違う・巨大・保存できない・読めない)、画面が出て、入力し直せる
  await t.broken({ url, keep: ['keiji_v1'], async redo(p) {
    await p.click('.type-card >> nth=0');
    await p.fill('#f-date', '2027-02-03');
    await p.fill('#f-_facility', '入力し直しクリニック');
    await p.click('button[type="submit"]');
    await p.waitForSelector('#view-output.on');
    assert.match(await p.textContent('#poster'), /入力し直しクリニック/);
  } });
});
