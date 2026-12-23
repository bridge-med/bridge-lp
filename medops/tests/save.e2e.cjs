/* 保存の失敗・控えの書き出しと読み込みを、画面を操作して確かめる。 node medops/tests/save.e2e.cjs */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const pw = require('playwright');

const ROOT = path.resolve(__dirname, '../..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const got = []; // サーバーに届いた要求(URL と参照元)
const server = http.createServer((req, res) => {
  got.push(decodeURIComponent(`${req.url} ${req.headers.referer || ''}`));
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  const f = p.endsWith('/') ? p + 'index.html' : p;
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

const KEY = 'medops-sheet:closing-schedule';
let base;
const open = async (ctx, init) => {
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e)));
  page.on('dialog', (d) => d.accept().catch(() => {}));
  await page.route((u) => !u.href.startsWith(base), (r) => r.abort());
  if (init) await page.addInitScript(init);
  await page.goto(base + '/medops/templates/closing-schedule/');
  await page.waitForSelector('#sheet.is-ready');
  return page;
};
const failSet = () => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; };
const breakSet = (page) => page.evaluate(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
const fixSet = (page) => page.evaluate(() => { Storage.prototype.setItem = window.__set; });
const say = (page) => page.textContent('[data-say]');
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const wait = (page) => page.waitForTimeout(550);
const owner = (page, n) => page.locator('[data-f="o"]').nth(n);
/* 拠点統合の表を二つのタブで開く */
const twoMergers = async (ctx) => {
  const go = async () => { const p = await open(ctx); await p.goto(base + '/medops/templates/merger-schedule/'); await p.waitForSelector('#sheet.is-ready'); return p; };
  const a = await go(); const b = await go();
  const ways = (p) => p.locator('[data-table]').first().locator('.st-row').evaluateAll((rows) => rows.map((r) => r.querySelector('textarea').value));
  const store = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('medops-sheet:merger-schedule')).tables.ways);
  /* 一度保存して、表が端末にある状態から始める */
  await a.locator('[data-table] .st-row').last().locator('textarea').last().fill('先の記入'); await wait(a); await wait(b);
  return { a, b, ways, store };
};
const OK = /保存しました|消しました$|戻しました$|読み込みました$/;

const tests = {
  '検索の言葉はサーバーへ送らない。同じ画面で探し直しても、戻っても、前に配った ?q= のリンクでも、同じ一覧になる': async (ctx) => {
    const page = await open(ctx, null); await page.setViewportSize({ width: 390, height: 844 });
    const list = () => page.locator('#tplList > a:visible').count();
    const at = async (word, n) => {
      await page.waitForFunction((w) => document.querySelector('#fQ')?.value === w, word);
      assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('q') || '', word); assert.equal(await list(), n);
    };
    const menu = async (word) => { await page.click('#moBurger'); await page.fill('#dSearch', word); await page.press('#dSearch', 'Enter'); };
    got.length = 0;
    await page.goto(base + '/medops/index.html'); await page.fill('#homeQ', '閉院').then(() => page.press('#homeQ', 'Enter')); await at('閉院', 6);
    await menu('面接'); await at('面接', 2);
    assert.equal(await page.isVisible('.mo-drawer'), false, 'メニューが、結果の上に開いたまま');
    await page.goBack(); await at('閉院', 6);
    await page.fill('#fQ', '面接'); await at('面接', 2); await page.reload(); await at('面接', 2);
    const all = await page.locator('#tplList > a').count(); await page.click('#fReset'); await at('', all);
    assert.deepEqual(got.filter((u) => /閉院|面接/.test(u)), [], '言葉がサーバーに届いた');
    await page.goto(`${base}/medops/templates/index.html?q=${encodeURIComponent('閉院')}`); await at('閉院', 6); assert.equal(new URL(page.url()).search, '');
    assert.deepEqual(page.errors, []);
    // 画面の JavaScript が動く前に押されても、送らない
    const off = await ctx.browser().newContext({ javaScriptEnabled: false }); const p = await off.newPage(); await p.route((u) => !u.href.startsWith(base), (r) => r.abort());
    got.length = 0; await p.goto(base + '/medops/articles/index.html'); await p.fill('#hSearch', '閉院'); await p.press('#hSearch', 'Enter'); await p.waitForURL('**/templates/index.html*');
    assert.deepEqual(got.filter((u) => u.includes('閉院')), []); await off.close();
  },
  '最初から保存できない端末: 2つ目を入力しても、1つ目が画面から消えない': async (ctx) => {
    const page = await open(ctx, failSet);
    await page.fill('[data-base]', '2027-03-31'); await wait(page);
    await owner(page, 0).fill('担当A'); await wait(page);
    await owner(page, 1).fill('担当B'); await wait(page);
    assert.equal(await page.inputValue('[data-base]'), '2027-03-31');
    assert.equal(await owner(page, 0).inputValue(), '担当A');
    assert.match(await say(page), /保存できていません/);
  },
  '途中から失敗し、直ってからの保存で、失敗中の入力が戻らない': async (ctx) => {
    const page = await open(ctx);
    await owner(page, 0).fill('前'); await wait(page);
    await breakSet(page);
    await owner(page, 0).fill('後'); await wait(page);
    assert.match(await say(page), /保存できていません/);
    await fixSet(page);
    await owner(page, 1).fill('B'); await wait(page);
    assert.equal(await owner(page, 0).inputValue(), '後');
    const s = await stored(page);
    assert.deepEqual(Object.values(s.rows).map((r) => r.o).sort(), ['B', '後'].sort());
  },
  '失敗中の行の削除と元に戻すで、成功の表示を出さない': async (ctx) => {
    const page = await open(ctx);
    await owner(page, 0).fill('A'); await wait(page);
    await breakSet(page);
    await page.click('[data-clear]');
    await page.click('[data-undo]');
    const t = await say(page);
    assert.match(t, /保存できていません/);
    assert.doesNotMatch(t, OK);
    assert.equal(await owner(page, 0).inputValue(), 'A');
  },
  '失敗中は、やり直しのボタンと、離れる前の確認が出る': async (ctx) => {
    const page = await open(ctx);
    await breakSet(page);
    await owner(page, 0).fill('A'); await wait(page);
    assert.equal(await page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))), true);
    await fixSet(page);
    await page.click('[data-retry]');
    assert.equal(Object.values((await stored(page)).rows)[0].o, 'A');
    assert.equal(await page.isVisible('[data-retry]'), false);
    assert.equal(await page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))), false);
  },
  'localStorage に触れない端末でも、記入と CSV ができる': async (ctx) => {
    const page = await open(ctx, () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } }); });
    await owner(page, 0).fill('A'); await wait(page);
    assert.match(await say(page), /保存できていません/);
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-csv]')]);
    assert.match(fs.readFileSync(await d.path(), 'utf8'), /,A,/);
    assert.deepEqual(page.errors, []);
  },
  '控えを書き出して、消して、読み込むと戻る。壊れたファイルと別の書式の控えは何も変えない': async (ctx) => {
    const page = await open(ctx);
    await page.fill('[data-base]', '2027-03-31');
    await owner(page, 0).fill('=HYPERLINK("x")\u{1F600}<img src=x onerror=alert(1)>'); await wait(page);
    const before = await stored(page);
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-export]')]);
    const file = await d.path(); const text = fs.readFileSync(file, 'utf8');
    await page.click('[data-clear]');
    assert.equal(await stored(page), null);
    const load = async (body) => { await page.setInputFiles('[data-import]', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(body) }); await page.waitForTimeout(200); };
    await load(text);
    const after = await stored(page);
    assert.deepEqual(after.rows, before.rows); assert.equal(after.base, before.base);
    assert.match(await say(page), /読み込みました/);
    for (const bad of ['{', 'null', '[]', '{"app":"bridge-manager-starter"}', JSON.stringify({ ...JSON.parse(text), sheet: 'leaving-handover' }), JSON.stringify({ ...JSON.parse(text), state: { v: 9 } })]) {
      await load(bad);
      assert.deepEqual((await stored(page)).rows, before.rows, bad.slice(0, 30));
      assert.doesNotMatch(await say(page), /読み込みました/);
    }
  },
  '別のタブの変更が届いても、保存できていない入力は画面に残る': async (ctx) => {
    const a = await open(ctx); const b = await open(ctx);
    await breakSet(a);
    await owner(a, 0).fill('A'); await wait(a);
    await owner(b, 1).fill('B'); await wait(b); await wait(a);
    assert.equal(await owner(a, 0).inputValue(), 'A');
    assert.equal(await owner(a, 1).inputValue(), 'B');
    await fixSet(a); await a.click('[data-retry]');
    assert.equal(Object.keys((await stored(a)).rows).length, 2);
  },
  '基準日が月末でも、期限が暦の数え方より早くならない(2027-02-28 の1か月以内は 3/31)': async (ctx) => {
    const page = await open(ctx);
    await page.fill('[data-base]', '2027-02-28');
    const li = page.locator('.sc[data-k="zeimu"]');
    assert.equal(await li.locator('[data-f="d"]').inputValue(), '2027-03-31');
    assert.match(await li.locator('[data-dow]').textContent(), /水/);
  },
  '保存の失敗中に相手が何度も書いても、回復後に行が重ならない': async (ctx) => {
    const { a, b, ways, store } = await twoMergers(ctx);
    await breakSet(b);
    await b.locator('[data-table] textarea').first().fill('Bの記入'); await wait(b);
    await a.locator('[data-table] [data-add]').first().click();
    const cell = a.locator('[data-table]').first().locator('.st-row').last().locator('textarea').first();
    for (const v of ['新', '新しい', '新しい行', '新しい行です']) { await cell.fill(v); await wait(a); await wait(b); }
    await fixSet(b); await b.click('[data-retry]');
    for (const rows of [await store(b), await ways(a), await ways(b)]) {
      const jobs = rows.map((r) => (typeof r === 'string' ? r : r.job));
      assert.deepEqual(jobs.filter((x) => /^新/.test(x)), ['新しい行です']);
      assert.equal(jobs[0], 'Bの記入');
    }
  },
  '保存の失敗中に消した行へ相手が書いても、別の行には付かず、知らせる': async (ctx) => {
    const { a, b, store } = await twoMergers(ctx);
    await breakSet(b);
    await b.locator('[data-table] .st-del').nth(2).click();
    await a.locator('[data-table] .st-row').nth(2).locator('textarea').first().fill('Aの直し'); await wait(a); await wait(b);
    await fixSet(b); await b.click('[data-retry]');
    const jobs = (await store(b)).map((r) => r.job);
    assert.equal(jobs.filter((x) => x === 'Aの直し').length, 1);
    assert.equal(jobs.filter((x) => x === '検査・物品の発注').length, 1);
    assert.match(await say(b), /確かめてください/);
  },
  '開設日 2027-04-01 の「6か月前まで」は 9/30 になり、窓口への確認を添える': async (ctx) => {
    const page = await open(ctx);
    await page.goto(base + '/medops/templates/opening-schedule/'); await page.waitForSelector('#sheet.is-ready');
    await page.fill('[data-base]', '2027-04-01');
    const li = page.locator('.sc[data-k="kata"]');
    assert.equal(await li.locator('[data-f="d"]').inputValue(), '2026-09-30');
    assert.match(await li.textContent(), /1日の違い/);
  },
  '渡す紙: 施設・作成した人・印刷した日・進み具合が載り、使い方の文と助言は載らない。空の書式は、手で書く紙として全部載る': async (ctx) => {
    const page = await open(ctx, () => { const D = Date; const t = new D('2026-12-23T10:00:00+09:00').getTime(); window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } }; });
    const go = async () => { await page.goto(base + '/medops/templates/leaving-handover/'); await page.waitForSelector('#sheet.is-ready'); };
    const print = async () => { await page.emulateMedia({ media: 'print' }); await page.evaluate(() => window.dispatchEvent(new Event('beforeprint'))); };
    const seen = (s) => page.locator(s).first().isVisible();
    await go(); await print();
    for (const s of ['.page-head .lead', '#judge', '[data-table="jobs"] .st-row']) assert.ok(await seen(s), `空の紙に ${s} がない`);
    assert.equal(await page.textContent('[data-printed]'), '');
    await page.emulateMedia({ media: 'screen' }); await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await page.fill('[data-field="_org"]', '架空まち整形外科'); await page.fill('[data-field="_by"]', '事務長 甲野'); await page.fill('[data-base]', '2027-01-31');
    await page.locator('.sc [data-f="c"]').first().check(); await page.locator('.sc [data-f="n"]').first().check();
    await page.locator('[data-table="jobs"] [data-c="job"]').first().fill('レセプトの点検'); await wait(page);
    await page.reload(); await page.waitForSelector('#sheet.is-ready'); await print();
    assert.match(await page.textContent('[data-printed]'), /^2026\/12\/2\d\(.\) 印刷　1 \/ 18 済み\(該当なし 1\)$/);
    assert.ok(await seen('[data-printed]'));
    assert.deepEqual(await page.locator('.sheet-who .pv').allTextContents(), ['架空まち整形外科', '事務長 甲野']);
    assert.equal(await page.locator('.sheet-base .pv').first().textContent(), '2027/1/31(日)');
    for (const s of ['.page-head .lead', '#judge', '.sheet-intro', '.sheet-out', '.sheet-old']) assert.ok(!(await seen(s)), `渡す紙に ${s} が載っている`);
    assert.equal(await page.locator('[data-table="jobs"] .st-row').evaluateAll((rows) => rows.filter((r) => r.offsetHeight > 0).length), 1, '空の行が紙に残る');
  },
  '退職: 最終出勤日を直すと、返却物の期限はその日、届出の期限は退職日からのまま': async (ctx) => {
    const page = await open(ctx);
    await page.goto(base + '/medops/templates/leaving-handover/'); await page.waitForSelector('#sheet.is-ready');
    const due = (k) => page.locator(`.sc[data-k="${k}"] [data-f="d"]`).inputValue();
    await page.fill('[data-base]', '2027-01-31');
    assert.equal(await page.inputValue('[data-end]'), '2027-01-31'); assert.equal(await due('return'), '2027-01-31');
    await page.fill('[data-end]', '2027-01-22');
    assert.equal(await due('return'), '2027-01-22'); assert.equal(await due('shaho'), '2027-02-05');
    assert.equal(await page.textContent('[data-end-odd]'), '', '有給休暇のぶん離れているのは普通なので、知らせない');
    await page.fill('[data-end]', '2027-02-10');
    assert.match(await page.textContent('[data-end-odd]'), /退職日より後/);
  },
  '狭い画面: 項目は1行にまとまり、押すと書く欄が開く。書いた期限・担当・メモがその1行に出る': async (ctx) => {
    const page = await open(ctx); await page.setViewportSize({ width: 390, height: 844 });
    const li = page.locator('.sc[data-k="hokenjo"]'); const more = li.locator('[data-more]');
    await page.fill('[data-base]', '2027-03-31');
    assert.equal(await li.locator('[data-f="o"]').isVisible(), false);
    assert.equal(await li.locator('[data-sum]').textContent(), '期限 2027/4/10(土)');
    const box = await more.boundingBox(); assert.ok(Math.round(box.height * 10) >= 440, `押す所の高さ ${box.height}`);
    await more.click();
    assert.equal(await more.getAttribute('aria-expanded'), 'true');
    await li.locator('[data-f="o"]').fill('事務長'); await li.locator('[data-f="m"]').fill('4/2に窓口へ'); await wait(page);
    await more.click();
    assert.equal(await li.locator('[data-f="m"]').isVisible(), false);
    assert.equal(await li.locator('[data-sum]').textContent(), '期限 2027/4/10(土) / 担当 事務長 / 4/2に窓口へ');
    await page.setViewportSize({ width: 1280, height: 900 });
    assert.equal(await li.locator('[data-f="m"]').isVisible(), true); assert.equal(await more.isVisible(), false);
    /* 狭い画面のまま刷っても、書いた欄は紙に出る */
    await page.setViewportSize({ width: 390, height: 844 }); await page.emulateMedia({ media: 'print' }); await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    assert.deepEqual(await li.locator('.pv').allTextContents(), ['2027/4/10(土)', '事務長', '4/2に窓口へ']);
    assert.ok(await li.locator('.pv').last().isVisible());
  },
  '月次の数字: 前月・前年同月との差を出し、読めない欄には出さない': async (ctx) => {
    const page = await open(ctx);
    await page.goto(base + '/medops/templates/monthly-management/'); await page.waitForSelector('#sheet.is-ready');
    const row = page.locator('[data-table="nums"] .st-row').nth(5); const df = (k) => row.locator(`[data-df="${k}"]`).textContent();
    await row.locator('[data-c="prev"]').fill('18,400'); await row.locator('[data-c="now"]').fill('17,600');
    assert.equal(await df('prev'), '今月は -800 (-4.3%)'); assert.equal(await df('last'), '');
    await row.locator('[data-c="last"]').fill('16,900'); assert.equal(await df('last'), '今月は +700 (+4.1%)');
    await row.locator('[data-c="now"]').fill('速報 17,600'); assert.equal(await df('prev'), '');
  },
};

(async () => {
  await new Promise((r) => server.listen(Number(process.env.PORT) || 0, r));
  base = `http://localhost:${server.address().port}`;
  const browser = await pw[process.env.BROWSER || 'chromium'].launch();
  let bad = 0;
  for (const [name, fn] of Object.entries(tests)) {
    const ctx = await browser.newContext({ acceptDownloads: true });
    ctx.setDefaultTimeout(5000);
    try { await fn(ctx); console.log('ok  ', name); }
    catch (e) { bad++; console.log('FAIL', name, '\n     ', String(e.message).split('\n').slice(0, 4).join(' | ')); }
    await ctx.close();
  }
  await browser.close(); server.close();
  process.exit(bad ? 1 : 0);
})();
