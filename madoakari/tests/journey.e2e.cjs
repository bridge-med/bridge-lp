// 窓あかりを、眺める人の順で通す: はじめて開く(いまの時刻で動く)→ キーボードで「一日を数分で見る」→ 戻す → 向きを変える → 開き直す → URL の時刻指定に変わった値 → 動きを減らす設定 → 6 つの幅 → ダーク。
// 記録を残さない作品。押せるボタンは 1 つ。node madoakari/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const { journey, ODD } = require('../../scripts/quality/journey.cjs');

journey('madoakari', async (t) => {
  const url = `${t.base}/madoakari/`;
  const CLOCK = /^([01]?\d|2[0-3]):[0-5]\d$/;
  // 動きのある状態で見る(動きを減らす設定は後で別に見る)
  const page = await t.open({ reducedMotion: 'no-preference' });
  await page.goto(url);
  const clock = async (p = page) => (await p.textContent('#clock')).slice(0, 5); // 秒は小さく後ろに付く
  const drawn = (p = page) => p.evaluate(() => { const c = document.querySelector('canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4001) if (d[i] || d[i + 1] || d[i + 2]) n++; return n; });

  // はじめて開く: 絵が描かれ、時計は端末のいまの時刻(日本時間に固定した端末で確かめる)
  await page.waitForFunction(() => /^\d\d:\d\d/.test(document.getElementById('clock').textContent));
  assert.match(await clock(), CLOCK);
  const now = await page.evaluate(() => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); });
  const [h, m] = (await clock()).split(':').map(Number);
  assert.ok(Math.abs(h * 60 + m - now) <= 1 || Math.abs(h * 60 + m - now) >= 1439, `時計 ${h}:${m} が、端末の時刻と違う`);
  assert.ok(await drawn() > 10, '絵が描かれていない');
  assert.equal((await page.textContent('#modeBtn')).trim(), '一日を数分で見る');
  await t.sizes(page, 'いまの時刻', async () => { assert.ok(await drawn() > 10, '幅を変えると絵が消えた'); });

  // ボタンはキーボードで押せる。押すと一日が早まわしになり、時計が進む。もう一度押すと、いまの時刻に戻る
  await t.reach(page, '#modeBtn', 6, '切り替え');
  await page.keyboard.press('Enter');
  assert.equal((await page.textContent('#modeBtn')).trim(), 'いまの時刻に戻す');
  const start = await clock();
  await page.waitForFunction((s) => document.getElementById('clock').textContent.slice(0, 5) !== s, start);
  assert.match(await clock(), CLOCK);
  // 向きを変えても、早まわしのまま動き続け、はみ出さない
  await t.rotate(page, () => page.textContent('#modeBtn'), '早まわし');
  assert.ok(await drawn() > 10);
  await page.keyboard.press('Space');
  assert.equal((await page.textContent('#modeBtn')).trim(), '一日を数分で見る');
  await page.waitForFunction((n) => { const [a, b] = document.getElementById('clock').textContent.slice(0, 5).split(':').map(Number); return Math.abs(a * 60 + b - n) <= 2; }, now);

  // 開き直す: いつも「いま」から(記録を残さない)。端末には何も置かない
  await page.reload();
  await page.waitForFunction(() => /^\d\d:\d\d/.test(document.getElementById('clock').textContent));
  assert.equal((await page.textContent('#modeBtn')).trim(), '一日を数分で見る');
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((k) => !/^bridge-(usage|theme)$/.test(k))), []);

  // URL の時刻指定(?t=)に変わった値が入っても、時計と絵が壊れない
  for (const v of ['13.5', '-5', '99999', 'abc', '1e309', '', encodeURIComponent(ODD.html), '１２']) {
    await page.goto(`${url}?t=${v}`);
    await page.waitForFunction(() => /^\d\d:\d\d/.test(document.getElementById('clock').textContent));
    assert.match(await clock(), CLOCK, `?t=${v}: 時計が ${await clock()}`);
    assert.ok(await drawn() > 10, `?t=${v}: 絵が描かれていない`);
    await t.plain(page, `?t=${v}`);
  }

  // 動きを減らす設定: 絵は出て、時計も読める
  const calm = await t.open({ reducedMotion: 'reduce' });
  await calm.goto(url);
  await calm.waitForFunction(() => /^\d\d:\d\d/.test(document.getElementById('clock').textContent));
  assert.ok(await drawn(calm) > 10, '動きを減らす設定で、絵が描かれていない');
  await calm.click('#modeBtn');
  assert.match(await clock(calm), CLOCK);
  await t.fits(calm, '動きを減らす設定');

  // ダーク: 下の文が読める
  const dark = await t.open({ scheme: 'dark' });
  await dark.goto(url);
  await dark.waitForFunction(() => /^\d\d:\d\d/.test(document.getElementById('clock').textContent));
  await t.readable(dark, 'ダーク');
  await t.tab(dark, 4, 'ダーク');

  // 端末の保存データが壊れていても(JSON でない・形が違う・巨大・保存できない・読めない)、画面が出て、入力し直せる
  await t.broken({ url, keys: ['bridge-usage', 'bridge-theme'], async redo(p) {
    await p.waitForFunction(() => /^\d\d:\d\d/.test(document.getElementById('clock').textContent));
    await p.click('#modeBtn');
    assert.equal((await p.textContent('#modeBtn')).trim(), 'いまの時刻に戻す');
    assert.ok(await drawn(p) > 10, '絵が描かれていない');
  } });
});
