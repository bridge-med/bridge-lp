// 現場のカルテを、読む人の順で通す: はじめて開く → キーボードで立場を選ぶ → カルテが立場ごとに変わる → 4 つの立場 × 6 つの幅 → 向きを変えても選んだ立場のまま → ダーク。
// 記録は残さない道具(開き直すと最初の立場に戻る)。紙は print.e2e.cjs。node karte/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const { journey } = require('../../scripts/quality/journey.cjs');

journey('karte', async (t) => {
  const url = `${t.base}/karte/`;
  const page = await t.open();
  await page.goto(url);
  const chart = () => page.innerText('#chart');
  const picked = () => page.$$eval('.role-btn', (l) => l.map((b) => b.getAttribute('aria-pressed')).join());

  // はじめて開く: 立場が 1 つ選ばれていて、カルテに文が出ている
  await page.waitForSelector('.role-btn[aria-pressed="true"]');
  await page.waitForFunction(() => document.querySelectorAll('#sBody .line').length > 0 && !document.getElementById('chart').classList.contains('rewriting')); // カルテは少し遅れて書かれる
  const first = await chart();
  assert.ok(first.replace(/\s/g, '').length > 200, 'カルテに文が出ていない');
  await t.sizes(page, 'はじめの立場');

  // キーボードだけで立場を選べる(Tab で届き、Enter と Space で選べる)。選ぶたびにカルテが変わる
  const seen = new Set([first]);
  let label = await page.textContent('#roleLabel');
  await t.reach(page, '.role-btn[data-key="leader"]', 30, '立場');
  for (const [key, how] of [['leader', 'Enter'], ['admin', 'Space'], ['staff', 'Enter']]) {
    await page.focus(`.role-btn[data-key="${key}"]`);
    await page.keyboard.press(how);
    await page.waitForSelector(`.role-btn[data-key="${key}"][aria-pressed="true"]`);
    assert.equal((await picked()).split(',').filter((v) => v === 'true').length, 1, '立場が 2 つ選ばれている');
    await page.waitForFunction((label) => document.getElementById('roleLabel').textContent !== label && !document.getElementById('chart').classList.contains('rewriting'), label);
    label = await page.textContent('#roleLabel');
    const text = await chart();
    assert.ok(!seen.has(text), `${key}: カルテが前の立場のまま`);
    seen.add(text);
    assert.doesNotMatch(text, /undefined|NaN|\$\{/, `${key}: 埋まっていない所がある`);
    await t.sizes(page, `立場 ${key}`);
  }

  // 向きを変えても、選んだ立場とカルテはそのまま
  await t.rotate(page, async () => [await picked(), await chart()], '立場 staff');
  await t.tab(page, 5, 'カルテ');

  // 開き直すと最初の立場(記録を残さない)。端末には何も置かない
  await page.reload();
  await page.waitForSelector('.role-btn[aria-pressed="true"]');
  assert.equal(await page.getAttribute('.role-btn[data-key="director"]', 'aria-pressed'), 'true');
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((k) => !/^bridge-(usage|theme)$/.test(k))), [], '記録を残さない道具が、端末に何か置いた');

  // ダーク
  const dark = await t.open({ scheme: 'dark' });
  await dark.goto(url);
  await dark.waitForSelector('.role-btn[aria-pressed="true"]');
  await t.readable(dark, 'ダーク');

  // 端末の保存データが壊れていても(JSON でない・形が違う・巨大・保存できない・読めない)、画面が出て、入力し直せる
  await t.broken({ url, keys: ['bridge-usage', 'bridge-theme'], async redo(p) {
    await p.waitForSelector('.role-btn[aria-pressed="true"]');
    await p.click('.role-btn[data-key="leader"]');
    await p.waitForSelector('.role-btn[data-key="leader"][aria-pressed="true"]');
    await p.waitForFunction(() => document.querySelectorAll('#sBody .line').length > 0);
  } });
});
