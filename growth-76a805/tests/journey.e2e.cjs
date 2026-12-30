// Growth OS を、使う人の順で通す: はじめて開く(見本あり)→ キーボードで画面を移る → 記録を書く(空・変わった字・長い語・1 万字)→ 直す・消す → 数の欄に変わった値 → 開き直す → 書き出し → 空にする → 読み込みで戻す → 壊れたファイル → 幅と向きとダーク。
// 保存の失敗・2 つのタブ・スマホの行の形は save.e2e.cjs。node growth-76a805/tests/journey.e2e.cjs(BROWSER で firefox / webkit)
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { journey, ODD } = require('../../scripts/quality/journey.cjs');

journey('growth-76a805', async (t) => {
  const url = `${t.base}/growth-76a805/`;
  const KEY = 'bridge-growth-v1';
  const page = await t.open({ acceptDownloads: true });
  await page.goto(url);
  const data = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const view = (id) => page.waitForSelector(`#view-${id}.active`);
  const toast = (re) => page.waitForFunction((s) => new RegExp(s).test(document.getElementById('toast').textContent), re.source);
  const go = async (id) => { await page.evaluate((h) => { location.hash = h; }, id); await view(id); };
  const unfold = async (id) => { if (!(await page.$eval(id, (d) => d.open))) await page.click(`${id} summary`); await page.waitForFunction((s) => document.querySelector(s).open, id); };
  const NAN = /NaN|Infinity|undefined|∞/;

  // はじめて開く: 見本が入っている。どの画面も、どの幅でもはみ出さない。キーボードで画面を移れる
  await view('dashboard');
  await t.sizes(page, 'Dashboard(見本)');
  for (const id of ['worklog', 'projects', 'ideas', 'content', 'revenue', 'convert', 'settings']) { await go(id); await t.fits(page, id); }
  await page.setViewportSize({ width: 1280, height: 800 });
  await go('dashboard');
  await t.reach(page, 'a[data-view="worklog"]', 10, 'メニュー');
  await page.keyboard.press('Enter');
  await view('worklog');
  await page.setViewportSize({ width: 390, height: 844 });

  // 記録を書く: 題が空・空白だけなら残さない。HTML・絵文字・切れ目のない長い語・1 万字を書いても、字のまま並び、はみ出さない
  await unfold('#fold-log');
  const logs = (await data()).worklogs.length;
  await page.click('#log-submit');
  await page.fill('#l-title', ODD.blank);
  await page.click('#log-submit');
  assert.equal((await data()).worklogs.length, logs, '題のない記録ができた');
  await page.fill('#l-title', `${ODD.html} ${ODD.word}`);
  await page.fill('#l-body', ODD.long);
  await page.fill('#l-tags', `${ODD.emoji},${ODD.word},,  ,${ODD.wide}`);
  await page.fill('#l-learnings', ODD.word);
  await t.rotate(page, () => page.$$eval('#form-log input, #form-log textarea', (l) => l.map((e) => e.value)), '記録を書く欄');
  await page.click('#log-submit');
  await toast(/記録しました/);
  assert.equal((await data()).worklogs.length, logs + 1);
  await t.plain(page, 'Worklog');
  await t.sizes(page, 'Worklog(長い記録)');
  await go('dashboard');
  await t.plain(page, 'Dashboard');
  await t.sizes(page, 'Dashboard(長い記録)');

  // プロジェクト・アイデア・コンテンツにも長い語。次にやることが Dashboard に出ても、はみ出さない
  await go('projects');
  await unfold('#fold-project');
  await page.fill('#p-title', ODD.word);
  await page.fill('#p-next', `${ODD.word} ${ODD.html}`);
  await page.fill('#p-tags', ODD.word);
  await page.click('#project-submit');
  await t.sizes(page, 'Projects(長い題)');
  await go('ideas');
  await unfold('#fold-idea');
  await page.fill('#i-title', ODD.word);
  await page.fill('#i-price', ODD.huge);
  // 1〜5 の欄に、範囲の外・小数・空を入れても、1〜5 に収める
  for (const [id, v] of [['#i-ease', '-5'], ['#i-revenue', '99999'], ['#i-motivation', '']]) await page.fill(id, v);
  await page.click('#idea-submit');
  const idea = (await data()).ideas.find((i) => i.title === ODD.word);
  for (const k of ['easeScore', 'revenueScore', 'motivationScore']) assert.ok(idea[k] >= 1 && idea[k] <= 5, `${k} が ${idea[k]}`);
  await t.sizes(page, 'Ideas(長い題)');
  await go('content');
  await unfold('#fold-content');
  await page.fill('#c-title', ODD.word);
  await page.fill('#c-url', 'javascript:window.__odd=1');
  await page.click('#content-submit');
  await t.sizes(page, 'Content(長い題)');
  assert.equal(await page.locator('#view-content a[href^="javascript:"]').count(), 0, 'http(s) でない URL が、押せるリンクになった');
  await go('dashboard');
  await t.sizes(page, 'Dashboard(長い題)');

  // 売上: 金額が空・字なら記録しない。小数や巨大な数でも、集計に計算できない値を出さない
  await go('revenue');
  await unfold('#fold-revenue');
  const rev = (await data()).revenue.length;
  await page.fill('#r-product', 'てすと商品');
  await page.click('#form-revenue button[type="submit"]');
  assert.equal((await data()).revenue.length, rev, '金額のない売上ができた');
  for (const amount of ['0', '1.5', '99999999999999999999']) {
    await page.fill('#r-product', ODD.word);
    await page.fill('#r-amount', amount);
    await page.fill('#r-memo', ODD.html);
    await page.click('#form-revenue button[type="submit"]');
    await toast(/売上を記録しました/);
    await page.evaluate(() => { document.getElementById('toast').textContent = ''; });
  }
  assert.doesNotMatch(await page.innerText('#view-revenue'), NAN);
  await t.plain(page, 'Revenue');
  await t.sizes(page, 'Revenue(巨大な数)');
  // 目標: 0・巨大な数でも、達成率に計算できない値を出さない
  for (const goal of ['0', '99999999999999999999', '', '50000']) {
    await go('settings');
    await page.fill('#s-goal', goal);
    await page.click('#form-settings button[type="submit"]');
    await toast(/目標を保存しました/);
    await page.evaluate(() => { document.getElementById('toast').textContent = ''; });
    for (const id of ['revenue', 'dashboard']) { await go(id); assert.doesNotMatch(await page.innerText(`#view-${id}`), NAN, `目標 ${goal || '空'}: ${id}`); await t.fits(page, `目標 ${goal || '空'} ${id}`); }
  }

  // 直す・消す: 記録を開いて題を直す。消すのは確かめてから(やめれば残る)
  await go('worklog');
  await page.click('#log-list [data-log-edit] >> nth=0');
  await page.waitForSelector('#log-delete:visible');
  await page.fill('#l-title', '直した題');
  await page.click('#log-submit');
  await page.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).worklogs.some((w) => w.title === '直した題'), KEY);
  await page.click('#log-list [data-log-edit] >> nth=0');
  await page.waitForSelector('#log-delete:visible');
  page.answer = false;
  await page.click('#log-delete');
  assert.equal((await data()).worklogs.length, logs + 1, 'やめたのに消えた');
  page.answer = true;
  await page.click('#log-delete');
  await page.waitForFunction(([k, n]) => JSON.parse(localStorage.getItem(k)).worklogs.length === n, [KEY, logs]);

  // 開き直す: 書いたものが残っている
  const kept = await data();
  const later = await t.again(page);
  await later.goto(`${url}#projects`);
  await later.waitForSelector('#view-projects.active');
  assert.ok((await later.innerText('#view-projects')).includes(ODD.word.slice(0, 30)));
  await later.close();

  // 書き出し → 空にする → 読み込みで戻す。壊れたファイルと関係のないファイルでは、何も変えない
  await go('settings');
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#s-export')]);
  const saved = await file.path();
  assert.deepEqual(JSON.parse(fs.readFileSync(saved, 'utf8')).projects, kept.projects, '書き出しの中身が、端末の記録と違う');
  await page.click('#s-clear');
  await toast(/空にしました/);
  assert.equal((await data()).projects.length, 0);
  for (const bad of ['{"worklogs":', '[1,2,3]', '{"v":99,"worklogs":[]}', ODD.html]) {
    await page.evaluate(() => { document.getElementById('toast').textContent = ''; });
    await page.setInputFiles('#s-import-file', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(bad) });
    await toast(/読み込めませんでした/);
    assert.equal((await data()).projects.length, 0, `読めないファイル(${bad.slice(0, 12)})で記録が変わった`);
  }
  await page.setInputFiles('#s-import-file', saved);
  await toast(/インポートしました/);
  const back = await data();
  for (const k of ['worklogs', 'projects', 'ideas', 'contentItems', 'revenue']) assert.deepEqual(back[k], kept[k], `戻した ${k} が、書き出す前と違う`);
  await t.plain(page, '読み込みの後');

  // ダーク
  const dark = await t.open({ scheme: 'dark' });
  await dark.goto(url);
  await dark.waitForSelector('#view-dashboard.active');
  await t.readable(dark, 'ダーク(Dashboard)');
  await dark.goto(`${url}#worklog`);
  await dark.waitForSelector('#view-worklog.active');
  await t.readable(dark, 'ダーク(Worklog)');

  // 端末の保存データが壊れていても(JSON でない・形が違う・巨大・保存できない・読めない)、画面が出て、入力し直せる
  await t.broken({ url, keys: ['bridge-growth-v1.broken', 'bridge-growth-v1.seen', 'growth:provider', 'growth:endpoint'], keep: [KEY], async redo(p) {
    await p.goto(`${url}#worklog`);
    await p.waitForSelector('#view-worklog.active');
    if (!(await p.$eval('#fold-log', (d) => d.open))) await p.click('#fold-log summary');
    await p.fill('#l-title', '入力し直し');
    await p.click('#log-submit');
    await p.waitForFunction(() => document.getElementById('toast').textContent.length > 0);
  } });
});
