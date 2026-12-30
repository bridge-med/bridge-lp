// ふたつめの波を、遊ぶ人の順で通す: はじめて開く → 印を置く・取る・置き直す → 向きを変えても印は残る → 放って 1 面を解く → 開き直すと続きから → 最後まで行った端末 → 端末に変わった記録があるとき → 6 つの幅で盤が画面に収まる → ダーク。
// 盤は canvas で、印は指かマウスで置く(キーボードでは置けない。「放つ」は押せる)。node futatsume/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const { journey, ODD, SIZES } = require('../../scripts/quality/journey.cjs');

journey('futatsume', async (t) => {
  const url = `${t.base}/futatsume/`;
  const KEY = 'futatsume:v1';
  const page = await t.open();
  await page.goto(url);
  const game = (p = page) => p.evaluate(() => window.__game.state());
  // 盤の中の位置(0〜1)を押す
  const tap = async (x, y, p = page) => {
    const b = await p.evaluate(() => { const r = document.getElementById('water').getBoundingClientRect(); const g = window.__game.board(); return { x: r.left + g.bx, y: r.top + g.by, B: g.B }; });
    await p.mouse.click(b.x + x * b.B, b.y + y * b.B);
  };
  // 盤(正方形)が画面の中にある
  const board = async (p, where) => {
    const v = p.viewportSize();
    await p.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [v.width, v.height]);
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); // 幅が変わった知らせが届いてから測る
    const g = await p.evaluate(() => window.__game.board());
    assert.ok(g.B > 100 && g.bx >= 0 && g.by >= 0 && g.bx + g.B <= v.width + 1 && g.by + g.B <= v.height + 1, `${where} ${v.width}×${v.height}: 盤が画面からはみ出す(${JSON.stringify(g)})`);
    await t.fits(p, where);
  };

  // はじめて開く: 1 面から。使い方の一文が出ている
  await page.waitForFunction(() => window.__game && window.__game.state().phase === 'place');
  assert.deepEqual([(await game()).mode, (await game()).stage, (await game()).marks], ['stage', 0, 0]);
  assert.equal(await page.isVisible('#hint'), true);
  for (const [width, height] of SIZES) { await page.setViewportSize({ width, height }); await board(page, '1 面'); }
  await page.setViewportSize({ width: 390, height: 844 });
  await board(page, '1 面');

  // 印を置く・同じ所を押すと取れる・置き直せる。使える数より多くは置けない
  await tap(0.3, 0.3);
  assert.equal((await game()).marks, 1);
  await tap(0.3, 0.3);
  assert.equal((await game()).marks, 0, '置いた印を押しても取れない');
  await tap(0.3, 0.5);
  await tap(0.7, 0.5);
  await tap(0.5, 0.2);
  assert.equal((await game()).marks, 2, '使える数より多く置けた');

  // 向きを変えても、置いた印は残り、盤は画面に収まる
  await page.setViewportSize({ width: 844, height: 390 });
  await board(page, '横向き');
  assert.equal((await game()).marks, 2, '横向きにすると印が消えた');
  await page.setViewportSize({ width: 390, height: 844 });
  await board(page, '縦に戻す');
  assert.equal((await game()).marks, 2, '縦に戻すと印が消えた');

  // 「放つ」はキーボードでも押せる。灯がともり、次の面へ進む
  await t.reach(page, '#act', 6, '放つ');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.state().stage === 1 && window.__game.state().phase === 'place');
  assert.equal(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).reached, KEY), 1);

  // 開き直す: 続きの面から。使い方の一文はもう出ない
  const later = await t.again(page);
  await later.goto(url);
  await later.waitForFunction(() => window.__game && window.__game.state().phase === 'place');
  assert.equal((await game(later)).stage, 1);
  assert.match(await later.getAttribute('#hint', 'class'), /hidden/);
  // 灯らない置き方で放っても止まらず、同じ面をやり直せる
  await tap(0.1, 0.1, later);
  await tap(0.15, 0.9, later);
  await later.click('#act');
  await later.waitForFunction(() => window.__game.state().phase === 'place' && window.__game.state().marks === 0, null, { timeout: 20000 });
  assert.equal((await game(later)).stage, 1);

  // 最後まで行った端末・変わった記録のある端末: 画面が止まらない。はじめから遊び直せる
  const stages = await page.evaluate(() => window.STAGES.length);
  for (const [saved, mode] of [[`{"reached":${stages},"hinted":true}`, 'water'], ['{"reached":99999999999999999999}', 'water'], ['{"reached":-5}', 'stage'], ['{"reached":"１２３"}', 'stage'], ['{"reached":1.7,"hinted":"<img>"}', 'stage'], ['[]', 'stage'], [ODD.html, 'stage']]) {
    const odd = await t.open({ storage: { [KEY]: saved } });
    await odd.goto(url);
    await odd.waitForFunction(() => !!window.__game);
    const s = await game(odd);
    assert.equal(s.mode, mode, `記録 ${saved.slice(0, 30)}`);
    if (mode === 'stage') assert.ok(Number.isInteger(s.stage) && s.stage >= 0 && s.stage < stages, `記録 ${saved.slice(0, 30)}: 面が ${s.stage}`);
    else {
      await tap(0.5, 0.5, odd); // 水面に触れると波が出るだけ
      await odd.click('#act');
      await odd.waitForFunction(() => window.__game.state().mode === 'stage' && window.__game.state().stage === 0);
    }
    await board(odd, `記録 ${saved.slice(0, 20)}`);
    await odd.context().close();
  }

  // ダーク: 端末の設定に従って地の色が暗くなる
  const dark = await t.open({ scheme: 'dark' });
  await dark.goto(url);
  await dark.waitForFunction(() => window.__game && window.__game.state().phase === 'place');
  const lum = await dark.evaluate(() => { const m = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number); return (m[0] + m[1] + m[2]) / 3; });
  assert.ok(lum < 80, `ダークで地が明るいまま(${lum})`);
  await t.readable(dark, 'ダーク');

  // 端末の保存データが壊れていても(JSON でない・形が違う・巨大・保存できない・読めない)、画面が出て、入力し直せる
  await t.broken({ url, async redo(p) {
    await p.waitForFunction(() => !!window.__game);
    if ((await game(p)).mode === 'water') await p.click('#act');
    await p.waitForFunction(() => window.__game.state().mode === 'stage' && window.__game.state().phase === 'place');
    const marks = (await game(p)).marks;
    await tap(0.31, 0.47, p);
    await p.waitForFunction((n) => window.__game.state().marks !== n, marks);
  } });
});
