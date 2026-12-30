// 二度手間さがしを、使う人の順で通す: はじめて開く → キーボードで部署と手作業を選ぶ → 自分の項目を足す(空・変わった字・長い語)→ 結果 → 直す → 開き直す → やり直す → 幅と向きとダーク。
// 保存の失敗と 2 つのタブは save.e2e.cjs。node nidodema/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const { journey, ODD } = require('../../scripts/quality/journey.cjs');

journey('nidodema', async (t) => {
  const url = `${t.base}/nidodema/`;
  const page = await t.open();
  await page.goto(url);
  const on = (id) => page.waitForSelector(`#view-${id}.on`);
  const toast = (re) => page.waitForFunction((s) => new RegExp(s).test(document.getElementById('toast').textContent), re.source);

  // はじめて開く: 「つづきから」は出ない。キーボードだけで、部署を選び、手作業に印を付け、頻度と時間を選べる
  await on('intro');
  assert.equal(await page.isVisible('#intro-continue'), false);
  await t.sizes(page, '入口');
  await t.reach(page, '#intro-start', 8, '入口');
  await page.keyboard.press('Enter');
  await on('dept');
  await t.reach(page, '.dept-item', 8, '部署');
  await page.keyboard.press('Enter');
  await on('check');
  assert.equal(await page.isDisabled('#check-result'), true, '何も選んでいないのに結果へ進める');
  await t.reach(page, '.task-head[data-toggle="g1"]', 8, '手作業');
  await page.keyboard.press('Space');
  await t.reach(page, '[data-task="g1"][data-f="daily"]', 4, '頻度');
  await page.keyboard.press('Enter');
  await t.reach(page, '[data-task="g1"][data-m="m15"]', 8, '時間');
  await page.keyboard.press('Space');
  assert.equal(await page.getAttribute('[data-task="g1"][data-f="daily"]', 'aria-pressed'), 'true');
  assert.equal(await page.getAttribute('[data-task="g1"][data-m="m15"]', 'aria-pressed'), 'true');
  assert.equal((await page.textContent('#check-result')).trim(), '結果を見る(1件)');

  // 自分の項目: 空や空白だけでは足さない。分けかたを選んでいなければ足さない
  await page.click('#custom-add');
  await toast(/ひとことで書いて/);
  await page.fill('#custom-label', ODD.blank);
  await page.click('#custom-add');
  assert.equal(await page.locator('.task-head').count(), 9);
  await page.fill('#custom-label', ODD.html);
  await page.click('#custom-add');
  await toast(/近いものを選んで/);
  assert.equal(await page.inputValue('#custom-label'), ODD.html, '書いた文が消えた');
  // 変わった字は字のまま載る。切れ目のない長い語でも、行が画面の外へ出ない
  await page.click('#custom-cls [data-cls="a"]');
  await page.click('#custom-add');
  for (const v of [ODD.emoji + ODD.wide, ODD.word.slice(0, 80)]) {
    await page.fill('#custom-label', v);
    await page.click('#custom-cls [data-cls="b"]');
    await page.click('#custom-add');
  }
  assert.equal(await page.locator('.task-head').count(), 12);
  await t.plain(page, '足した項目');
  assert.ok((await page.textContent('#task-list')).includes('<b>太字</b>'));
  await t.sizes(page, '手作業(足した後)');
  await t.rotate(page, () => page.$$eval('#task-list [aria-pressed="true"], #task-list .task-label', (l) => l.map((e) => e.textContent)), '手作業');

  // 結果: 選んだ頻度と時間から月の時間が出る(毎日 22 回 × 15 分 = 5.5 時間)。添える文に何を書いても字のまま
  await page.click('#check-result');
  await on('result');
  assert.match(await page.textContent('#result-stmt'), /5\.5時間/);
  await page.fill('#memo-author', ODD.html.slice(0, 40));
  await page.fill('#memo-ask', (ODD.emoji + ODD.long).slice(0, 200));
  await t.plain(page, '結果');
  await t.sizes(page, '結果');
  await t.tab(page, 5, '結果');

  // 印刷の表: 切れ目のない長い語を足していても、字がマスの外へ出ない(A4 の版面の幅で見る)
  const size = page.viewportSize();
  await page.setViewportSize({ width: 703, height: 1000 });
  await page.emulateMedia({ media: 'print' });
  assert.ok(await page.locator('#sheet td').count() > 0, '印刷の表がない');
  assert.deepEqual(await page.$$eval('#sheet th, #sheet td', (l) => l.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.slice(0, 20))), [], '印刷の表のマスから、字がはみ出す');
  await page.emulateMedia({ media: null });
  await page.setViewportSize(size);

  // 直す: チェックに戻って時間を変えると、結果が変わる
  await page.click('#result-back');
  await on('check');
  await page.click('[data-task="g1"][data-m="m60"]');
  await page.click('#check-result');
  await on('result');
  assert.match(await page.textContent('#result-stmt'), /22時間/);
  assert.equal(await page.inputValue('#memo-author'), ODD.html.slice(0, 40), '添える文が消えた');

  // 開き直す: 「つづきから」が出て、印・足した項目・添える文が残っている
  await page.reload();
  await on('intro');
  assert.equal(await page.isVisible('#intro-continue'), true);
  await page.click('#intro-continue');
  await on('check');
  assert.equal(await page.getAttribute('[data-task="g1"][data-m="m60"]', 'aria-pressed'), 'true');
  assert.equal(await page.locator('.task-head').count(), 12);
  await page.click('#check-result');
  assert.equal(await page.inputValue('#memo-ask'), (ODD.emoji + ODD.long).slice(0, 200));

  // やり直す: 確かめてから消す。やめれば残る。消したら、次に開いても戻らない
  await page.click('#result-top');
  await on('intro');
  page.answer = false;
  await page.click('#intro-restart');
  assert.equal(page.asks.length, 1);
  assert.equal(await page.locator('#view-intro.on').count(), 1);
  assert.ok(await page.evaluate(() => localStorage.getItem('nidodema_v1')), 'やめたのに消えた');
  page.answer = true;
  await page.click('#intro-restart');
  await on('dept');
  await page.reload();
  assert.equal(await page.isVisible('#intro-continue'), false);

  // ダーク
  const dark = await t.open({ scheme: 'dark' });
  await dark.goto(url);
  await t.readable(dark, 'ダーク(入口)');
  await dark.click('#intro-start');
  await dark.click('.dept-item >> nth=1');
  await dark.click('.task-head >> nth=0');
  await t.readable(dark, 'ダーク(手作業)');

  // 端末の保存データが壊れていても(JSON でない・形が違う・巨大・保存できない・読めない)、画面が出て、入力し直せる
  await t.broken({ url, keep: ['nidodema_v1'], async redo(p) {
    await p.click('#intro-start:visible, #intro-continue:visible');
    await p.waitForSelector('#view-dept.on, #view-check.on');
    if (await p.isVisible('#view-dept')) await p.click('.dept-item >> nth=0');
    await p.waitForSelector('#view-check.on');
    const head = '.task-head >> nth=0';
    const was = await p.getAttribute(head, 'aria-expanded');
    const before = await p.textContent('#check-result');
    await p.click(head);
    await p.waitForFunction((s) => document.getElementById('check-result').textContent !== s, before).catch(async () => assert.notEqual(await p.getAttribute(head, 'aria-expanded'), was, '印を付けても変わらない'));
  } });
});
