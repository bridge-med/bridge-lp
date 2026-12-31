// いったん保留を、使う人の順で通す: はじめて開く → キーボードで足す → 空・変わった値では足せない → 書きかけはほかの画面を見ても残る → 変わった字・長い語・巨大な金額 → 詳細 → 買う・見送る → ふりかえり → 開き直す → 消す → 幅と向きとダーク。
// 保存の失敗と読めない記録は save.e2e.cjs。node ittan-horyu/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const { journey, ODD } = require('../../scripts/quality/journey.cjs');

journey('ittan-horyu', async (t) => {
  const url = `${t.base}/ittan-horyu/`;
  const page = await t.open();
  await page.goto(url);
  const items = (p = page) => p.evaluate(() => JSON.parse(localStorage.getItem('ittan-horyu:v1') || '{"items":[]}').items);
  const toast = (re) => page.waitForFunction((s) => new RegExp(s).test(document.getElementById('toast').textContent), re.source);
  const NAN = /NaN|Infinity|undefined|∞/;

  // はじめて開く: 保留はまだない。キーボードだけで「追加」へ行ける
  await page.waitForSelector('[data-tab="add"]');
  assert.equal((await items()).length, 0);
  await t.sizes(page, 'ホーム(空)');
  await page.click('[data-tab="list"]');
  await t.fits(page, '保留中(空)');
  await page.click('[data-tab="monthly"]');
  assert.doesNotMatch(await page.innerText('body'), NAN);
  await t.fits(page, 'ふりかえり(空)');
  await page.click('[data-tab="home"]');
  await t.reach(page, '[data-tab="add"]', 12, 'ホーム');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#f-name');

  // 空・空白だけの名前、空・負の価格では足せない。書いた欄は残る
  await page.click('#submit-add');
  await toast(/アイテム名を入れて/);
  await page.fill('#f-name', ODD.blank);
  await page.click('#submit-add');
  await page.fill('#f-name', 'かばん');
  for (const price of ['', '-5']) {
    await page.fill('#f-price', price);
    await page.evaluate(() => { document.getElementById('toast').textContent = ''; });
    await page.click('#submit-add');
    await toast(/価格を入れて/);
  }
  assert.equal((await items()).length, 0, '名前か価格のないものが保留された');
  assert.equal(await page.inputValue('#f-name'), 'かばん');

  // 書きかけ: 選び直しても、ほかの画面を見て戻っても、向きを変えても残る
  await page.fill('#f-name', ODD.html.slice(0, 60));
  await page.fill('#f-price', '12000');
  await page.fill('#f-url', 'javascript:window.__odd=1');
  await page.fill('#f-memo', `${ODD.emoji}${ODD.word}`);
  await page.click('[data-cat="本"]');
  await page.click('[data-period="24h"]');
  const typed = () => page.$$eval('#f-name, #f-price, #f-url, #f-memo, #screen button.active, main button.active', (l) => l.map((e) => e.value || e.textContent));
  const before = await typed();
  await t.rotate(page, typed, '追加');
  await page.click('[data-tab="list"]');
  await page.click('[data-tab="add"]');
  await page.waitForSelector('#f-name');
  assert.deepEqual(await typed(), before, 'ほかの画面を見て戻ると、書きかけが消えた');
  await t.sizes(page, '追加(書いた後)');
  await t.tab(page, 5, '追加');

  // 足す: 一覧に、書いた字のまま出る。http(s) でない URL は、押せるリンクにしない
  await page.click('#submit-add');
  await page.waitForSelector('.item');
  await t.plain(page, '保留中');
  await page.focus('.item');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-decide="skip"]');
  await t.plain(page, '詳細');
  assert.equal(await page.locator('a[href^="javascript:"]').count(), 0, 'http(s) でない URL が、押せるリンクになった');
  await t.sizes(page, '詳細');

  // 巨大な金額・小数・切れ目のない長い名前と 1 万字のメモでも、はみ出さず、合計に計算できない値を出さない
  for (const [name, price] of [[ODD.word.slice(0, 60), '99999999999999999999'], ['小数の値段', '1.5'], [ODD.wide + ODD.emoji, '１２３']]) {
    await page.click('[data-tab="add"]');
    await page.fill('#f-name', name);
    await page.fill('#f-price', price).catch(() => page.fill('#f-price', '123')); // 全角の数は、数の欄には入らない
    await page.fill('#f-memo', ODD.long);
    await page.fill('#f-url', `https://example.com/${ODD.word}`);
    await page.click('#submit-add');
    await page.waitForFunction((n) => JSON.parse(localStorage.getItem('ittan-horyu:v1')).items.some((i) => i.name === n), name);
  }
  assert.equal((await items()).length, 4);
  await t.sizes(page, '保留中(4 件)');
  await page.click(`.item:has-text("${ODD.word.slice(0, 20)}")`);
  await page.waitForSelector('[data-decide="skip"]');
  await t.sizes(page, '詳細(長い名前・巨大な金額)');

  // 見送る・買う → ふりかえり。数に計算できない値を出さない
  await page.focus('[data-decide="skip"]');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('ittan-horyu:v1')).items.some((i) => i.status === 'skipped'));
  await page.waitForSelector('.tab.active[data-tab="home"]'); // 決めると、少しおいてホームへ戻る
  await page.click('[data-tab="list"]');
  await page.click('.item >> nth=0');
  await page.click('[data-decide="buy"]');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('ittan-horyu:v1')).items.filter((i) => i.status !== 'holding' && i.status !== 'pending').length >= 2);
  await page.waitForSelector('.tab.active[data-tab="home"]');
  for (const tab of ['home', 'list', 'monthly']) {
    await page.click(`[data-tab="${tab}"]`);
    assert.doesNotMatch(await page.innerText('body'), NAN, tab);
    await t.plain(page, tab);
    await t.sizes(page, `${tab}(決めた後)`);
  }

  // 開き直す: 保留と決めた結果が残る
  const kept = await items();
  const later = await t.again(page);
  await later.goto(url);
  await later.waitForSelector('[data-tab="list"]');
  assert.deepEqual(await items(later), kept);
  await later.click('[data-tab="list"]');
  assert.equal(await later.locator('.item').count(), kept.filter((i) => !i.decidedAt).length);

  // ダーク
  const dark = await t.open({ scheme: 'dark' });
  await dark.goto(url);
  await dark.click('[data-tab="add"]');
  await dark.fill('#f-name', 'かばん');
  await t.readable(dark, 'ダーク(追加)');

  // 金額と日付が読めない項目があっても、NaN を出さず、項目は残し、原文の控えを置く
  const raw = JSON.stringify({ items: [{ id: 'h_1', name: '古い項目', price: '1,200', category: 'ガジェット', reason: '欲しい', coolingPeriod: '3d', createdAt: '9999-99-99', status: 'holding' }], v: 1 });
  const odd = await t.open({ storage: { 'ittan-horyu:v1': raw } });
  await odd.goto(url);
  await odd.click('[data-tab="list"]');
  await odd.waitForSelector('.item:has-text("古い項目")');
  assert.doesNotMatch(await odd.textContent('body'), /NaN|Invalid Date/);
  assert.equal(await odd.evaluate(() => localStorage.getItem('ittan-horyu:v1:bak')), raw);
  const fixed = await odd.evaluate(() => JSON.parse(localStorage.getItem('ittan-horyu:v1')).items[0]);
  assert.equal(fixed.price, 1200, '桁区切りの金額が 0 になった');
  assert.ok(!isNaN(Date.parse(fixed.createdAt)), '直した日付が書き戻されていない');

  // 端末の保存データが壊れていても(JSON でない・形が違う・巨大・保存できない・読めない)、画面が出て、入力し直せる
  await t.broken({ url, keep: ['ittan-horyu:v1'], async redo(p, how) {
    await p.click('[data-tab="add"]');
    await p.fill('#f-name', '入力し直し');
    await p.fill('#f-price', '1200');
    await p.click('#submit-add');
    if (how !== 'full' && how !== 'denied') return p.waitForSelector('.item:has-text("入力し直し")');
    // 保存できない端末: 知らせて、書いた欄は残る
    await p.waitForFunction(() => document.getElementById('toast').textContent.includes('保存できません'));
    assert.equal(await p.inputValue('#f-name'), '入力し直し');
  } });
});
