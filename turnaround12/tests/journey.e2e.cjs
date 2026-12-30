// ターンアラウンド12 を、使う人の順で通す: はじめて開く → キーボードだけで進める → 途中で閉じて開き直す → 12 週を終える → 結果 → 自己ベストが次に開いても出る → 端末に変わった記録があるとき → 幅と向きとダーク。
// 保存の失敗と壊れた記録は save.e2e.cjs。node turnaround12/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const { journey, ODD } = require('../../scripts/quality/journey.cjs');

journey('turnaround12', async (t) => {
  const url = `${t.base}/turnaround12/`;
  const KEY = 'turnaround12_v1';
  const page = await t.open();
  // 賭けの結果は乱数で決まる。固定しないと、途中で GAME OVER になって通しが時間切れになる回がある
  await page.context().addInitScript(() => { Math.random = () => 0; });
  await page.goto(url);
  const week = (p = page) => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || '{}').week), KEY);
  // 1 週ぶん進める: 選ぶ → 結果を読む → 次の週へ
  const turn = async (p, n) => {
    const title = await p.textContent('.scene-title');
    await p.click(`.choice >> nth=${n}`);
    await p.waitForSelector('[data-action="next"]');
    await p.click('[data-action="next"]');
    await p.waitForFunction((s) => !!document.querySelector('.screen-result') || ((document.querySelector('.scene-title') || {}).textContent !== s && !!document.querySelector('.choice')), title);
  };

  // はじめて開く: 続きも自己ベストも出ない。キーボードだけで始められる
  await page.waitForSelector('[data-action="start"]');
  assert.equal(await page.locator('[data-action="resume"], .best-badge').count(), 0);
  await t.sizes(page, 'トップ');
  await t.reach(page, '[data-action="start"]', 8, 'トップ');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-action="begin"]');
  await t.sizes(page, 'ストーリー');
  await t.reach(page, '[data-action="begin"]', 8, 'ストーリー');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.choice');
  await t.sizes(page, '第 1 週');

  // キーボードだけで 2 週進める(選ぶ → 次の週へ。押した後、次に押すものまで少ない Tab で届く)
  for (let n = 0; n < 2; n++) {
    await t.reach(page, '.choice', 4, `第 ${n + 1} 週`);
    await page.keyboard.press(n ? 'Space' : 'Enter');
    await page.waitForSelector('[data-action="next"]');
    await t.fits(page, '週の結果');
    await t.reach(page, '[data-action="next"]', 4, '週の結果');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.choice');
  }
  assert.equal(await week(), 3);
  await t.rotate(page, () => page.textContent('.scene-title'), '遊んでいる画面');

  // 途中で閉じて開き直す: 続きが主ボタンで、同じ週から続く
  const later = await t.again(page);
  await later.goto(url);
  assert.equal(await later.getAttribute('.btn-primary', 'data-action'), 'resume');
  await later.click('[data-action="resume"]');
  await later.waitForSelector('.choice');
  assert.equal(await week(later), 3);
  for (let i = 0; i < 12 && !(await later.locator('.screen-result').count()); i++) await turn(later, i % 3);

  // 結果: どの幅でもはみ出さない。読み込み直しても見られ、自己ベストは次に開いても出る
  await later.waitForSelector('.screen-result');
  await t.sizes(later, '結果');
  await t.tab(later, 6, '結果');
  await later.reload();
  await later.waitForSelector('.screen-result');
  await t.fits(later, '結果(読み込み直し)');
  await later.click('[data-action="home"]');
  await later.waitForSelector('[data-action="start"]');
  assert.equal(await later.locator('.best-badge').count(), 1, '自己ベストがトップに出ていない');
  assert.equal(await later.locator('[data-action="resume"]').count(), 0, '終わった回の続きが出ている');

  // 端末に変わった記録があるとき: 画面が止まらず、HTML は字のまま。はじめから遊べる
  const html = '<img src=\\"odd:\\" onerror=\\"window.__odd=1\\">';
  for (const [state, bestRec] of [
    [`{"screen":"play","week":"${html}","stats":{"cash":-99999999999,"trust":"${html}"},"deck":[],"log":[]}`, `{"score":99999999999999999999,"rank":"${html}"}`],
    ['{"screen":"clear","week":12,"stats":{},"last":{"effects":{}},"log":' + JSON.stringify([ODD.long]) + '}', '{"score":-5,"rank":"😀"}'],
    ['{"screen":"gameover","cause":"__proto__","week":-1}', '{"score":"１２３","rank":1}'],
    ['[]', '[]'],
    [ODD.html, 'null'],
  ]) {
    const odd = await t.open({ storage: { [KEY]: state, turnaround12_best_v1: bestRec } });
    await odd.goto(url);
    await odd.waitForSelector('[data-action="start"]');
    await t.plain(odd, '変わった記録(トップ)');
    await t.fits(odd, '変わった記録(トップ)');
    await odd.click('[data-action="start"]');
    await odd.click('[data-action="begin"]');
    await odd.waitForSelector('.choice');
    await turn(odd, 0);
    await t.plain(odd, '変わった記録(遊ぶ)');
    await odd.context().close();
  }

  // ダーク
  const dark = await t.open({ scheme: 'dark' });
  await dark.goto(url);
  await t.readable(dark, 'ダーク(トップ)');
  await dark.click('[data-action="start"]');
  await dark.click('[data-action="begin"]');
  await dark.waitForSelector('.choice');
  await t.readable(dark, 'ダーク(遊ぶ)');

  // 端末の保存データが壊れていても(JSON でない・形が違う・巨大・保存できない・読めない)、画面が出て、入力し直せる
  await t.broken({ url, keys: ['turnaround12_best_v1'], async redo(p) {
    await p.waitForSelector('[data-action="start"], [data-action="home"]');
    if (!(await p.locator('[data-action="start"]').count())) await p.click('[data-action="home"]');
    await p.click('[data-action="start"]');
    await p.click('[data-action="begin"]');
    await p.waitForSelector('.choice');
    await turn(p, 0);
  } });
});
