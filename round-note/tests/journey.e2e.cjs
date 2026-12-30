// 本部長の巡回手帖を、使う人の順で通す: はじめて開く → キーボードで拠点を足す → 空では足せない → 記録を書く・直す・完了にする → 開き直す → 書き出し → 全部消す → 読み込みで戻す → 壊れたファイル → 長い入力 → 幅と向きとダーク。
// 保存の失敗は save.e2e.cjs。node round-note/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { journey, ODD } = require('../../scripts/quality/journey.cjs');

journey('round-note', async (t) => {
  const url = `${t.base}/round-note/`;
  const page = await t.open({ acceptDownloads: true });
  await page.goto(url);
  const data = () => page.evaluate(() => JSON.parse(localStorage.getItem('round-note:v1') || '{"facilities":[],"items":[]}'));
  const go = async (hash, sel) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForSelector(sel); };

  // はじめて開く: 拠点はなく、足す欄が出る。空と空白だけでは足せない
  await page.waitForSelector('[data-form="add-facility"]');
  await t.sizes(page, 'はじめの画面');
  await page.click('[data-form="add-facility"] button.btn');
  await page.fill('[data-form="add-facility"] [name="name"]', ODD.blank);
  await page.click('[data-form="add-facility"] button.btn');
  assert.equal((await data()).facilities.length, 0, '名前のない拠点ができた');

  // キーボードだけで拠点を足す(欄へ Tab で届き、Enter で足せる)。名前に HTML を書いても字のまま
  await t.reach(page, '[data-form="add-facility"] [name="name"]', 12, '拠点を足す');
  await page.keyboard.type('北 <b>太字</b> 医院');
  await page.keyboard.press('Tab');
  await page.keyboard.type(ODD.emoji);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.composer textarea'); // 足すと、その拠点が開く
  assert.equal((await data()).facilities[0].name, '北 <b>太字</b> 医院');
  await go('#/', '.sites a');
  await t.plain(page, '拠点の一覧');
  await t.reach(page, '.sites a', 12, '拠点の一覧');
  await page.keyboard.press('Enter');
  const text = page.locator('.composer textarea');
  await text.waitFor();

  // 記録を書く: 空では残らない。メモ → 宿題(担当・期限つき)。向きを変えても書きかけは残る
  await page.click('.composer button.btn');
  assert.equal((await data()).items.length, 0);
  await text.fill(`受付の待ちが長い ${ODD.html}`);
  await t.rotate(page, () => text.inputValue(), '書きかけ');
  await page.click('.composer button.btn');
  await page.waitForSelector('.row');
  await t.plain(page, '記録');
  await page.check('.composer [name="type"][value="task"]');
  await page.fill('.composer [name="who"]', ODD.wide);
  await page.click('.composer [data-action="due"][data-days="7"]');
  await page.locator('.composer textarea').fill('点検表を出す');
  await page.click('.composer button.btn');
  await page.waitForSelector('[data-action="toggle"]');
  let d = await data();
  assert.equal(d.items.length, 2);
  assert.match(d.items.find((i) => i.type === 'task').due, /^\d{4}-\d\d-\d\d$/);
  await t.sizes(page, '拠点の画面');
  await t.tab(page, 8, '拠点の画面');

  // 直す: 文を変えて保存。完了にする(キーボードの Space)
  await page.click('[data-action="edit"] >> nth=0');
  await page.fill('[data-form="edit"] [name="text"]', '点検表を月末までに出す');
  await page.click('[data-form="edit"] button.btn');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('round-note:v1')).items.some((i) => i.text === '点検表を月末までに出す'));
  await page.focus('[data-action="toggle"]');
  await page.keyboard.press('Space');
  await page.waitForSelector('[data-action="toggle"][aria-pressed="true"]');

  // 開き直す: 拠点も記録も、完了の印も残る。書きかけも残る
  await page.locator('.composer textarea').fill('書きかけの文');
  await page.reload();
  await page.waitForSelector('.composer textarea');
  assert.equal(await page.locator('.composer textarea').inputValue(), '書きかけの文');
  assert.equal(await page.locator('[data-action="toggle"][aria-pressed="true"]').count(), 1);
  await go('#/follow', '.tabs, main');
  await t.sizes(page, '期限の一覧');
  await go('#/report', '[data-report="comment"]');
  await page.fill('[data-report="comment"]', ODD.long.slice(0, 2000) + ODD.word);
  await t.plain(page, '報告');
  await t.sizes(page, '報告');

  // 書き出し → 全部消す → 読み込みで戻す
  await go('#/data', '[data-action="export-json"]');
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('[data-action="export-json"]')]);
  const saved = await file.path();
  const kept = await data();
  const backup = JSON.parse(fs.readFileSync(saved, 'utf8'));
  assert.equal(JSON.stringify(backup).includes('点検表を月末までに出す'), true, '書き出しに記録が入っていない');
  await page.click('[data-action="clear"]');
  await page.waitForFunction(() => !JSON.parse(localStorage.getItem('round-note:v1') || '{"facilities":[]}').facilities.length);
  await go('#/data', '#file');
  // 壊れたファイル・関係のないファイルは、置き換えずに知らせる
  for (const bad of ['{"facilities":', '[1,2,3]', ODD.html]) {
    await page.setInputFiles('#file', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(bad) });
    await page.waitForFunction(() => document.getElementById('toast').textContent.length > 0);
    assert.equal(await page.locator('[data-action="import-ok"]').count(), 0, `読めないファイル(${bad.slice(0, 12)})を取り込もうとした`);
    await page.evaluate(() => { document.getElementById('toast').textContent = ''; });
  }
  await t.plain(page, '読み込み');
  await page.setInputFiles('#file', saved);
  await page.click('[data-action="import-ok"]');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('round-note:v1')).items.length === 2);
  d = await data();
  assert.deepEqual(d.facilities, kept.facilities, '戻した拠点が、書き出す前と違う');
  assert.deepEqual(d.items, kept.items, '戻した記録が、書き出す前と違う');
  await go('#/', '.sites a');
  assert.equal(await page.locator('.sites a').count(), 1);

  // 長い入力: 切れ目のない長い語の拠点名と記録でも、どの幅でもはみ出さない
  await page.click('[data-action="facility-add"]');
  await page.fill('[data-form="add-facility"] [name="name"]', ODD.word.slice(0, 40));
  await page.fill('[data-form="add-facility"] [name="leader"]', ODD.word.slice(0, 20));
  await page.click('[data-form="add-facility"] button.btn');
  await page.waitForSelector('.composer textarea');
  await go('#/', '.sites a');
  assert.equal(await page.locator('.sites a').count(), 2);
  await t.sizes(page, '長い名前の拠点の一覧');
  await page.click(`.sites a:has-text("${ODD.word.slice(0, 40)}")`);
  await page.locator('.composer textarea').fill((ODD.word + ODD.long).slice(0, 500));
  await page.click('.composer button.btn');
  await page.waitForSelector('.row');
  await t.sizes(page, '長い記録');
  await go('#/report', '#doc');
  await t.sizes(page, '長い記録の報告');

  // ダーク
  const dark = await t.open({ scheme: 'dark' });
  await dark.goto(url);
  await dark.click('[data-action="sample"]');
  await dark.waitForSelector('.sites a');
  await t.readable(dark, 'ダーク(見本の一覧)');
  await dark.click('.sites a >> nth=0');
  await dark.waitForSelector('.composer textarea');
  await t.readable(dark, 'ダーク(見本の拠点)');

  // 端末の保存データが壊れていても(JSON でない・形が違う・巨大・保存できない・読めない)、画面が出て、入力し直せる
  await t.broken({ url, session: ['round-note:draft'], keep: ['round-note:v1'], async redo(p, how) {
    await p.evaluate(() => { location.hash = '#/'; });
    await p.waitForSelector('[data-form="add-facility"], [data-action="facility-add"]');
    if (!(await p.locator('[data-form="add-facility"]').count())) await p.click('[data-action="facility-add"]');
    await p.fill('[data-form="add-facility"] [name="name"]', '入力し直し医院');
    await p.click('[data-form="add-facility"] button.btn');
    if (how !== 'full' && how !== 'denied') {
      await p.waitForSelector('.composer textarea');
      await p.fill('.composer textarea', '入力し直し'); // 書きかけ(端末の控え)にも入力できる
      return;
    }
    // 保存できない端末: 知らせて、書いた欄は残る
    await p.waitForFunction(() => /保存できません/.test(document.body.innerText));
    assert.equal(await p.inputValue('[data-form="add-facility"] [name="name"]'), '入力し直し医院');
  } });
});
