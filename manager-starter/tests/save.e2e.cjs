/* 保存の失敗・控えの書き出しと読み込みを、画面を操作して確かめる。 node manager-starter/tests/save.e2e.cjs */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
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

const KEY = 'ms-90days';
let base;
const open = async (ctx, init) => {
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e)));
  page.on('dialog', (d) => d.accept().catch(() => {}));
  await page.route((u) => !u.href.startsWith(base), (r) => r.abort());
  if (init) await page.addInitScript(init);
  await page.goto(base + '/manager-starter/90days/');
  await page.waitForSelector('#d90.js');
  return page;
};
const breakSet = (page) => page.evaluate(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
const fixSet = (page) => page.evaluate(() => { Storage.prototype.setItem = window.__set; });
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const warned = (page) => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
const check = (page, id) => page.check(`#i-${id} input[type=checkbox]`);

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
    await page.goto(base + '/manager-starter/index.html'); await menu('1on1'); await at('1on1', 2);
    await menu('AI'); await at('AI', 1);
    assert.equal(await page.isVisible('.mo-drawer'), false, 'メニューが、結果の上に開いたまま');
    await page.goBack(); await at('1on1', 2);
    await page.fill('#fQ', 'AI'); await at('AI', 1); await page.reload(); await at('AI', 1);
    await page.fill('#fQ', '１on１'); await at('１on１', 2); assert.equal(await page.locator('#artResults a:visible').count(), 1); await page.fill('#fQ', 'AI'); await at('AI', 1); assert.equal(await page.isVisible('#artResults'), false, '前の言葉の記事が残った');
    const all = await page.locator('#tplList > a').count(); await page.click('#fReset'); await at('', all);
    assert.deepEqual(got.filter((u) => /1on1|AI/.test(u)), [], '言葉がサーバーに届いた');
    await page.goto(`${base}/manager-starter/templates/index.html?q=${encodeURIComponent('1on1')}`); await at('1on1', 2); assert.equal(new URL(page.url()).search, '');
    assert.deepEqual(page.errors, []);
    // 画面の JavaScript が動く前に押されても、送らない
    const off = await ctx.browser().newContext({ javaScriptEnabled: false }); const p = await off.newPage(); await p.route((u) => !u.href.startsWith(base), (r) => r.abort());
    got.length = 0; await p.goto(base + '/manager-starter/articles/index.html'); await p.fill('#hSearch', '1on1'); await p.press('#hSearch', 'Enter'); await p.waitForURL('**/templates/index.html*');
    assert.deepEqual(got.filter((u) => u.includes('1on1')), []); await off.close();
  },
  '保存に失敗したら入力の近くに出て、直ればもう一度保存できる': async (ctx) => {
    const page = await open(ctx);
    await check(page, 'expect');
    await breakSet(page);
    await check(page, 'time');
    assert.equal(await page.isVisible('#dSave'), true);
    assert.match(await page.textContent('#dSave'), /保存できていません/);
    assert.equal(await warned(page), true);
    assert.equal(await page.isChecked('#i-time input[type=checkbox]'), true);
    await fixSet(page);
    await page.click('#dRetry');
    assert.deepEqual(Object.keys((await stored(page)).done).sort(), ['expect', 'time']);
    assert.equal(await page.isVisible('#dSave'), false);
    assert.equal(await warned(page), false);
  },
  '一度失敗しても、空きができれば次の操作から保存される': async (ctx) => {
    const page = await open(ctx);
    await breakSet(page);
    await check(page, 'expect');
    await fixSet(page);
    await check(page, 'time');
    assert.deepEqual(Object.keys((await stored(page)).done).sort(), ['expect', 'time']);
  },
  '消せなかったのに「記録を消しました」と出さない': async (ctx) => {
    const page = await open(ctx);
    await check(page, 'expect');
    await page.evaluate(() => { Storage.prototype.removeItem = () => { throw new DOMException('no', 'SecurityError'); }; });
    await page.click('#dClear');
    assert.doesNotMatch(await page.textContent('#dNotice'), /記録を消しました/);
    assert.match(await page.textContent('#dNotice'), /消せませんでした/);
  },
  'localStorage に触れない端末でも、記入してコピーできる形で残る': async (ctx) => {
    const page = await open(ctx, () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } }); });
    await check(page, 'expect');
    assert.equal(await page.isVisible('#dSave'), true);
    assert.match(await page.textContent('#dSummary'), /期待されていること/);
    assert.deepEqual(page.errors, []);
  },
  '書き出して、消して、読み込むと戻る。壊れたファイルと別の道具の控えは何も変えない': async (ctx) => {
    const page = await open(ctx);
    await page.fill('#dStart', '2026-12-01');
    await check(page, 'expect');
    await page.fill('#dAsk', '=1+1 😀 <img src=x onerror=alert(1)>\n2行目');
    const before = await stored(page);
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#dExport')]);
    const text = fs.readFileSync(await d.path(), 'utf8');
    await page.click('#dClear');
    assert.equal(await stored(page), null);
    const load = async (body) => { await page.setInputFiles('#dImport', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(body) }); await page.waitForTimeout(200); };
    await load(text);
    assert.deepEqual(await stored(page), before);
    assert.equal(await page.inputValue('#dAsk'), before.ask);
    for (const bad of ['{', 'null', '[]', '{"app":"bridge-medops","state":{}}', JSON.stringify({ ...JSON.parse(text), state: { v: 9 } }), JSON.stringify({ ...JSON.parse(text), state: { v: 1 } })]) {
      await load(bad);
      assert.deepEqual(await stored(page), before, bad.slice(0, 30));
      assert.match(await page.textContent('#dNotice'), /変えていません/);
    }
  },
  '保存できていないタブは、別のタブの変更が届いても自分の記入を失わない': async (ctx) => {
    const a = await open(ctx); const b = await open(ctx);
    await breakSet(a);
    await check(a, 'expect');
    await check(b, 'time'); await a.waitForTimeout(300);
    assert.equal(await a.isChecked('#i-expect input[type=checkbox]'), true);
    assert.equal(await a.isChecked('#i-time input[type=checkbox]'), true);
    await fixSet(a); await a.click('#dRetry');
    assert.deepEqual(Object.keys((await stored(a)).done).sort(), ['expect', 'time']);
  },
  '保存できない間に控えを読み込んでも、元に戻せる': async (ctx) => {
    const page = await open(ctx);
    await page.fill('#dAsk', '控えの内容');
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#dExport')]);
    const text = fs.readFileSync(await d.path(), 'utf8');
    await breakSet(page);
    await page.fill('#dAsk', '未保存の入力');
    await page.setInputFiles('#dImport', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await page.locator('#dUndo').click();
    assert.equal(await page.inputValue('#dAsk'), '未保存の入力');
    await fixSet(page); await page.click('#dRetry');
    assert.equal((await stored(page)).ask, '未保存の入力');
  },
  'もう一度の保存も失敗したら、そう出る': async (ctx) => {
    const page = await open(ctx);
    await breakSet(page);
    await check(page, 'expect');
    await page.click('#dRetry');
    assert.match(await page.textContent('#dSaveText'), /もう一度試しましたが/);
  },
  '保存の失敗中に相手が続けて打っても、回復後は相手の最後の字になる': async (ctx) => {
    const a = await open(ctx); const b = await open(ctx);
    await breakSet(b);
    await check(b, 'expect');
    for (const v of ['ab', 'abc', 'abcd']) { await a.fill('#dAsk', v); await b.waitForFunction((x) => document.querySelector('#dAsk').value === x, v, { timeout: 2000 }).catch(() => {}); }
    await fixSet(b); await b.click('#dRetry');
    assert.equal((await stored(b)).ask, 'abcd');
    assert.ok((await stored(b)).done.expect);
  },
  '読み込みの後に消す・別のタブが直すと、「元に戻す」は出ない': async (ctx) => {
    const page = await open(ctx);
    await page.fill('#dAsk', '前の人の記録');
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#dExport')]);
    const text = fs.readFileSync(await d.path(), 'utf8');
    const load = async () => { await page.setInputFiles('#dImport', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(text) }); await page.locator('#dUndo').waitFor(); };
    await load();
    await page.click('#dClear');
    assert.equal(await page.isVisible('#dUndo'), false);
    assert.equal(await stored(page), null);
    await load();
    const other = await open(ctx);
    await check(other, 'time');
    await page.waitForFunction(() => document.querySelector('#i-time input').checked);
    assert.equal(await page.isVisible('#dUndo'), false);
    await load();
    await other.click('#dClear');
    await page.waitForFunction(() => !document.querySelector('#dAsk').value);
    assert.equal(await page.isVisible('#dUndo'), false);
  },
  '無料テンプレートは、どれも書き込む欄のある A4 1枚で刷れる': async (ctx) => {
    const { publishedTemplates } = await import(pathToFileURL(path.join(ROOT, 'manager-starter/data/templates.mjs')).href);
    const page = await ctx.newPage();
    await page.route((u) => !u.href.startsWith(base), (r) => r.abort());
    await page.emulateMedia({ media: 'print' });
    const MM = 96 / 25.4;
    /* 同じ紙が、Firefox では Chromium より 4mm ほど高くなる(CI で 178→182mm)。Chromium だけの手元でも気づけるよう、余分に空ける */
    const spare = (process.env.BROWSER || 'chromium') === 'chromium' ? 10 : 0;
    for (const t of publishedTemplates()) {
      const land = !!t.content.sheet?.land;
      await page.setViewportSize({ width: Math.floor((land ? 273 : 186) * MM), height: 900 });
      await page.goto(`${base}/manager-starter/templates/${t.slug}/`);
      const r = await page.evaluate(() => {
        const p = document.querySelector('.paper');
        const seen = (el) => !!el && el.getClientRects().length > 0;
        const blanks = p && [...p.querySelectorAll('td:empty,i')].filter((e) => e.getBoundingClientRect().height > 20).length;
        return { h: p && p.getBoundingClientRect().height, wide: p && p.scrollWidth > p.clientWidth + 1, blanks, body: seen(document.querySelector('.prose .cl')), head: seen(document.querySelector('.mo-header')) };
      });
      assert.ok(r.h > 0, `${t.slug}: 紙が出ない`);
      assert.ok(r.h <= ((land ? 186 : 273) - 4 - spare) * MM, `${t.slug}: 1枚に収まらない(${Math.round(r.h / MM)}mm)`);
      assert.equal(r.wide, false, `${t.slug}: 横にはみ出す`);
      assert.ok(r.blanks >= 2, `${t.slug}: 書き込む欄が無い`);
      assert.deepEqual([r.body, r.head], [false, false], `${t.slug}: 画面の説明が紙に出る`);
    }
  },
  '上司や相手の目に触れる紙に、本人向けの助言を刷らない': async (ctx) => {
    const page = await ctx.newPage();
    await page.route((u) => !u.href.startsWith(base), (r) => r.abort());
    for (const [slug, re] of [['boss-report-format', /安心材料|立派な相談|ゼロ報告|逆に組み立てる/], ['first-oneonone-questions', /本音|答えにくそう|約束しない|離れて聞いて/]]) {
      await page.goto(`${base}/manager-starter/templates/${slug}/`);
      assert.doesNotMatch(await page.textContent('.paper'), re, slug);
    }
  },
  '文例はそのまま貼れる形、表の見出しはExcelの列に分かれる形でコピーされる': async (ctx) => {
    await ctx.addInitScript(() => { window.__c = []; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__c.push(t); } } }); });
    const page = await ctx.newPage();
    await page.route((u) => !u.href.startsWith(base), (r) => r.abort());
    await page.goto(`${base}/manager-starter/templates/boss-report-format/`);
    await page.getByRole('button', { name: '文例をコピー' }).click();
    await page.getByRole('button', { name: 'この内容をテキストでコピー' }).first().click();
    const [sample, all] = await page.evaluate(() => window.__c);
    assert.match(sample, /^【状況】[^\n]+\n【課題】[^\n]+\n【対応】[^\n]+\n【相談】[^\n]+$/);
    assert.doesNotMatch(all, /□/);
    await page.goto(`${base}/manager-starter/templates/team-issue-sheet/`);
    await page.getByRole('button', { name: /表の見出しをコピー/ }).click();
    const cols = (await page.evaluate(() => window.__c[0])).split('\n');
    assert.deepEqual(cols[0].split('\t'), ['課題', '影響', '次の一手', '担当', '期限', '状態']);
    assert.equal(cols[1].split('\t').length, 6);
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
